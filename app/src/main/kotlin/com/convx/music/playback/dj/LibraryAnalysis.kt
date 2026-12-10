/**
 * Convx Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.convx.music.playback.dj

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Intent
import android.content.IntentFilter
import androidx.core.content.ContextCompat
import android.content.Context
import androidx.core.app.NotificationCompat
import androidx.core.net.toUri
import androidx.media3.common.util.UnstableApi
import com.convx.music.R
import com.convx.music.db.MusicDatabase
import com.convx.music.playback.AudioCache
import com.convx.music.listentogether.ListenTogetherPlayerConnectionBridge
import org.koin.core.context.GlobalContext
import com.convx.music.playback.smart.TrackAnalyzer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.coroutines.coroutineContext
import com.convx.music.playback.smart.StemQuality
import com.convx.music.playback.smart.StemSeparator
import com.convx.music.constants.StemQualityKey
import com.convx.music.constants.AutomixPerformanceModeKey
import com.music.bitchord.data.settings.AutomixPerformanceMode
import com.convx.music.utils.get
import com.convx.music.utils.dataStore
import com.convx.music.extensions.toEnum
import kotlinx.coroutines.flow.first

@OptIn(UnstableApi::class)
object LibraryAnalysis {
    data class Target(val id: String, val durationSeconds: Int, val title: String, val stems: Boolean = false)

    data class Progress(
        val running: Boolean = false,
        val done: Int = 0,
        val total: Int = 0,
        val current: String? = null,
    )

    private const val POLL_MS = 500L
    private const val PER_SONG_TIMEOUT_MS = 5 * 60_000L
    private const val CHANNEL_ID = "analysis_progress"
    private const val NOTIFICATION_ID = 5679
    private const val ACTION_CANCEL = "com.convx.music.ANALYSIS_CANCEL"

    /** Set by the media service on its player thread; read only as a thread-safe snapshot. */
    @Volatile private var playbackBusy = false

    fun updatePlaybackBusy(busy: Boolean) {
        playbackBusy = busy
    }

    internal fun shouldDeferBulkAnalysis(mode: AutomixPerformanceMode, busy: Boolean): Boolean =
        mode.yieldsToPlayback && busy

    private fun shouldYield(context: Context): Boolean =
        shouldDeferBulkAnalysis(
            context.dataStore[AutomixPerformanceModeKey].toEnum(AutomixPerformanceMode.EFFICIENT),
            playbackBusy,
        )

    private suspend fun awaitBulkSlot(context: Context, jamActive: () -> Boolean): Boolean {
        while (!jamActive()) {
            if (!shouldYield(context)) return true
            delay(POLL_MS)
        }
        return false
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val queue = BulkAnalysisQueue<Target> { it.id }
    private var job: Job? = null
    private val _progress = MutableStateFlow(Progress())
    val progress: StateFlow<Progress> = _progress

    @Synchronized
    fun analyze(context: Context, targets: List<Target>) {
        val bridge = GlobalContext.get().get<ListenTogetherPlayerConnectionBridge>()
        if (bridge.jamActive.value || job?.isCancelled == true) return
        val added = queue.offer(targets)
        if (added == 0) return
        _progress.update { it.copy(running = true, total = it.total + added) }
        if (job == null) startWorker(context.applicationContext) { bridge.jamActive.value }
    }

    // Caller holds the LibraryAnalysis monitor. A completed worker owns cleanup until
    // its callback hands the queue to a successor; new submissions cannot be lost.
    private fun startWorker(context: Context, jamActive: () -> Boolean) {
        val next = scope.launch(start = CoroutineStart.LAZY) { work(context) }
        job = next
        next.invokeOnCompletion { failure ->
            synchronized(this@LibraryAnalysis) {
                if (job === next) {
                    job = null
                    queue.finish()
                    if (failure != null || jamActive()) queue.clear()
                    if (queue.isEmpty()) _progress.value = Progress()
                    else startWorker(context, jamActive)
                }
            }
        }
        next.start()
    }

    suspend fun analyzeLibrary(context: Context, database: MusicDatabase, stems: Boolean = false) {
        analyze(context, database.localSongDurations().map { Target(it.id, it.duration, it.title, stems) })
    }

    @Synchronized
    fun cancel() {
        queue.clear()
        job?.cancel()
    }

    private suspend fun work(context: Context) {
        val bridge = GlobalContext.get().get<ListenTogetherPlayerConnectionBridge>()
        val analyzer = TrackAnalyzer(context, AudioCache, analysisAllowed = { !bridge.jamActive.value })
        val cancelReceiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) = cancel()
        }
        var receiverRegistered = false
        try {
            ContextCompat.registerReceiver(context, cancelReceiver, IntentFilter(ACTION_CANCEL), ContextCompat.RECEIVER_NOT_EXPORTED)
            receiverRegistered = true
            val quality = context.dataStore.data.first()[StemQualityKey].toEnum(StemQuality.FAST)
            while (!bridge.jamActive.value) {
                if (queue.isEmpty() || !awaitBulkSlot(context) { bridge.jamActive.value }) break
                val song = queue.poll() ?: break
                _progress.update { it.copy(current = song.title) }
                notify(context, _progress.value)
                val uri = if (song.id.startsWith("content://") || song.id.startsWith("file://")) song.id.toUri()
                else "https://music.youtube.com/watch?v=${song.id}".toUri()
                analyzer.request(song.id, uri, song.durationSeconds.toDouble())
                if (!awaitAnalysis(analyzer, song.id) { shouldYield(context) || bridge.jamActive.value }) {
                    analyzer.cancelPending()
                    if (bridge.jamActive.value) break
                    // Preserve the active identity and resume it when playback is idle.
                    queue.retryActive(song)
                    _progress.update { it.copy(current = null) }
                    continue
                }
                if (bridge.jamActive.value) break
                if (song.stems) {
                    if (!awaitBulkSlot(context) { bridge.jamActive.value }) break
                    val preempted = java.util.concurrent.atomic.AtomicBoolean(false)
                    val split = withContext(Dispatchers.IO) {
                        StemSeparator.separate(context, song.id, uri, song.durationSeconds, quality) {
                            if (shouldYield(context)) preempted.set(true)
                            coroutineContext.isActive && !bridge.jamActive.value && !preempted.get()
                        }
                    }
                    if (bridge.jamActive.value) break
                    if (!split && preempted.get()) {
                        queue.retryActive(song)
                        _progress.update { it.copy(current = null) }
                        continue
                    }
                    if (split) analyzer.applyStemMask(song.id)
                }
                _progress.update { it.copy(done = it.done + 1) }
                queue.finish()
            }
        } finally {
            if (receiverRegistered) runCatching { context.unregisterReceiver(cancelReceiver) }
            try {
                analyzer.release()
            } finally {
                (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIFICATION_ID)
            }
        }
    }

    /** False means interrupted by playback or a listening session, not completed. */
    private suspend fun awaitAnalysis(
        analyzer: TrackAnalyzer,
        id: String,
        shouldInterrupt: () -> Boolean,
    ): Boolean {
        var waited = 0L
        while (!analyzer.isAnalysed(id) && waited < PER_SONG_TIMEOUT_MS) {
            if (shouldInterrupt()) return false
            // Nothing queued and nothing stored: the request was skipped (e.g. phone too hot).
            if (waited > 0 && !analyzer.isAnalysing(id)) break
            delay(POLL_MS)
            waited += POLL_MS
        }
        return !shouldInterrupt()
    }

    private fun notify(context: Context, progress: Progress) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, context.getString(R.string.analysis_channel), NotificationManager.IMPORTANCE_LOW)
                .apply { setShowBadge(false) },
        )
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setContentTitle(context.getString(R.string.analysis_title))
            .setContentText(context.getString(R.string.analysis_progress, progress.done, progress.total, progress.current.orEmpty()))
            .setStyle(NotificationCompat.BigTextStyle().bigText(context.getString(R.string.analysis_advice)))
            .setProgress(progress.total, progress.done, false)
            .addAction(
                0,
                context.getString(R.string.analysis_cancel),
                PendingIntent.getBroadcast(
                    context, 0, Intent(ACTION_CANCEL).setPackage(context.packageName),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                ),
            )
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .build()
        // Without the notification permission this is a no-op; the in-app banner still shows.
        runCatching { manager.notify(NOTIFICATION_ID, notification) }
    }
}
