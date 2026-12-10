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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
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
import java.util.concurrent.ConcurrentLinkedQueue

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

    private suspend fun awaitBulkSlot(context: Context, jamActive: () -> Boolean): Boolean {
        while (!jamActive()) {
            val mode = context.dataStore[AutomixPerformanceModeKey].toEnum(AutomixPerformanceMode.EFFICIENT)
            if (!shouldDeferBulkAnalysis(mode, playbackBusy)) return true
            delay(POLL_MS)
        }
        return false
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val queue = ConcurrentLinkedQueue<Target>()
    private var job: Job? = null
    private val _progress = MutableStateFlow(Progress())
    val progress: StateFlow<Progress> = _progress

    @Synchronized
    fun analyze(context: Context, targets: List<Target>) {
        if (GlobalContext.get().get<ListenTogetherPlayerConnectionBridge>().jamActive.value) return
        val waiting = queue.mapTo(HashSet()) { it.id }
        val fresh = targets.filter { waiting.add(it.id) }
        if (fresh.isEmpty()) return
        queue.addAll(fresh)
        _progress.value = _progress.value.copy(running = true, total = _progress.value.total + fresh.size)
        if (job?.isActive != true) job = scope.launch { work(context.applicationContext) }
    }

    suspend fun analyzeLibrary(context: Context, database: MusicDatabase, stems: Boolean = false) {
        analyze(context, database.localSongDurations().map { Target(it.id, it.duration, it.title, stems) })
    }

    fun cancel() {
        job?.cancel()
    }

    private suspend fun work(context: Context) {
        val bridge = GlobalContext.get().get<ListenTogetherPlayerConnectionBridge>()
        val analyzer = TrackAnalyzer(context, AudioCache, analysisAllowed = { !bridge.jamActive.value })
        val cancelReceiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) = cancel()
        }
        ContextCompat.registerReceiver(context, cancelReceiver, IntentFilter(ACTION_CANCEL), ContextCompat.RECEIVER_NOT_EXPORTED)
        val quality = context.dataStore.data.first()[StemQualityKey].toEnum(StemQuality.FAST)
        try {
            while (!bridge.jamActive.value) {
                if (queue.isEmpty() || !awaitBulkSlot(context) { bridge.jamActive.value }) break
                val song = queue.poll() ?: break
                _progress.value = _progress.value.copy(current = song.title)
                notify(context, _progress.value)
                val uri = if (song.id.startsWith("content://") || song.id.startsWith("file://")) song.id.toUri()
                else "https://music.youtube.com/watch?v=${song.id}".toUri()
                analyzer.request(song.id, uri, song.durationSeconds.toDouble())
                awaitAnalysis(analyzer, song.id)
                if (bridge.jamActive.value) break
                if (song.stems) {
                    if (!awaitBulkSlot(context) { bridge.jamActive.value }) break
                    withContext(Dispatchers.IO) {
                        val split = StemSeparator.separate(context, song.id, uri, song.durationSeconds, quality) { coroutineContext.isActive && !bridge.jamActive.value }
                        if (split) analyzer.applyStemMask(song.id)
                    }
                }
                _progress.value = _progress.value.copy(done = _progress.value.done + 1)
            }
        } finally {
            runCatching { context.unregisterReceiver(cancelReceiver) }
            analyzer.release()
            queue.clear()
            _progress.value = Progress()
            (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIFICATION_ID)
        }
    }

    private suspend fun awaitAnalysis(analyzer: TrackAnalyzer, id: String) {
        var waited = 0L
        while (!analyzer.isAnalysed(id) && waited < PER_SONG_TIMEOUT_MS) {
            // Nothing queued and nothing stored: the request was skipped (e.g. phone too hot).
            if (waited > 0 && !analyzer.isAnalysing(id)) break
            delay(POLL_MS)
            waited += POLL_MS
        }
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
