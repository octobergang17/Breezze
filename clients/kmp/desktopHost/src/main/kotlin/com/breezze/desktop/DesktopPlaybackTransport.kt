package com.breezze.desktop

import com.convx.music.playback.*
import javafx.application.Platform
import javafx.embed.swing.JFXPanel
import javafx.scene.Scene
import javafx.scene.layout.StackPane
import javafx.scene.media.MediaView
import javafx.scene.paint.Color
import javafx.scene.media.Media
import javafx.scene.media.MediaPlayer
import javafx.util.Duration
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.net.URI
import java.util.concurrent.atomic.AtomicLong

/** Platform media transport, using Convx's original resolver, queue navigator and playback models. */
internal class DesktopPlaybackTransport(
    private val resolver: AudioStreamResolver,
    private val settings: PlaybackSettingsRepository,
    private val checkpoints: PlaybackCheckpointRepository? = null,
    private val offlineAudio: DesktopOfflineAudio? = null,
) : PlaybackController {
    private val localAudio = SelectedLocalAudio()
    fun playLocalFile(file: java.nio.file.Path) {
        val track = localAudio.register(file) ?: return
        playTrack(track)
    }
    fun playLocalVideo(file: java.nio.file.Path) {
        val track = localAudio.registerVideo(file) ?: return
        playTrack(track)
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val clockOrigin = System.nanoTime()
    override val sleepTimer = PlaybackSleepTimer(scope, { (System.nanoTime() - clockOrigin) / 1_000_000L }, ::pause)
    @Volatile private var volume = 1.0
    private val generation = AtomicLong()
    private val checkpointWriter = checkpoints?.let { PlaybackCheckpointWriter(scope, it) }
    private var userChangedPlayback = false
    private var restoredPosition: Long? = null
    private var resolveJob: Job? = null
    private var startupJob: Job? = null
    private var player: MediaPlayer? = null // JavaFX thread only
    private var videoPanel: JFXPanel? = null
    private var videoView: MediaView? = null
    private var playerIsVideo = false

    // The view renders the existing media player; it never owns another audio transport.
    fun attachVideo(panel: JFXPanel) = fx {
        videoView?.mediaPlayer = null
        videoPanel?.scene = null
        val view = MediaView().apply { isPreserveRatio = true }
        val root = StackPane(view)
        root.style = "-fx-background-color: black;"
        view.fitWidthProperty().bind(root.widthProperty())
        view.fitHeightProperty().bind(root.heightProperty())
        videoPanel = panel
        videoView = view
        panel.scene = Scene(root, Color.BLACK)
        if (playerIsVideo) view.mediaPlayer = player
    }

    fun detachVideo(panel: JFXPanel) = fx {
        if (videoPanel === panel) {
            videoView?.mediaPlayer = null
            panel.scene = null
            videoView = null
            videoPanel = null
        }
    }
    private val tracks = mutableListOf<PlaybackRequestTrack>()
    private val navigator = PlaybackQueueNavigator()
    private var index = -1
    private val state = MutableStateFlow(PlaybackSnapshot.EMPTY)
    private val queue = MutableStateFlow(PlaybackQueueSnapshot.EMPTY)
    override val playbackSnapshot = state.asStateFlow()
    override val queueSnapshot = queue.asStateFlow()

    init {
        scope.launch {
            settings.observeSettings().collect { preferences ->
                val nextVolume = preferences.normalized().volume.toDouble()
                volume = nextVolume
                fx { player?.volume = nextVolume }
            }
        }
        if (checkpoints != null) scope.launch {
            val stored = try { checkpoints.getCheckpoint() }
                catch (cancelled: CancellationException) { throw cancelled }
                catch (_: Exception) { return@launch }
            if (userChangedPlayback) return@launch
            val restored = desktopCheckpoint(stored)
            tracks.addAll(restored.queue)
            index = restored.currentIndex
            restoredPosition = restored.positionMs.takeIf { index >= 0 }
            val track = tracks.getOrNull(index)
            state.value = PlaybackSnapshot.EMPTY.copy(
                track = track?.let { PlaybackTrackSnapshot(it.id, it.title, it.artists, it.providerId, it.artworkUrl) },
                durationMs = track?.durationMs, positionMs = restored.positionMs,
                repeatMode = restored.repeatMode, shuffleEnabled = restored.shuffleEnabled,
            )
            navigator.replaceQueue(tracks.size, index, restored.shuffleEnabled)
            publish(restoring = true)
        }
    }

    private fun checkpoint() = desktopCheckpoint(PlaybackCheckpoint(
        queue = tracks.toList(), currentIndex = index, positionMs = state.value.positionMs,
        repeatMode = state.value.repeatMode, shuffleEnabled = state.value.shuffleEnabled,
    ))

    private fun persist(force: Boolean = false) {
        if (userChangedPlayback) checkpointWriter?.save(checkpoint(), force)
    }

    suspend fun flushCheckpoint() {
        if (userChangedPlayback) checkpointWriter?.flush(checkpoint())
    }

    private fun fx(action: () -> Unit) = Platform.runLater { action() }
    private fun publish(restoring: Boolean = false) {
        if (!restoring) userChangedPlayback = true
        queue.value = PlaybackQueueSnapshot(tracks.map {
            PlaybackQueueEntry(it.id, it.title, it.artists, it.artworkUrl, it.providerId, it.durationMs, it.queueOrigin)
        }, index)
        val s = state.value
        state.value = s.copy(mediaItemIndex = index, mediaItemCount = tracks.size,
            canSkipPrevious = navigator.nextIndex(index, tracks.size, false, s.repeatMode, s.shuffleEnabled) != null,
            canSkipNext = navigator.nextIndex(index, tracks.size, true, s.repeatMode, s.shuffleEnabled) != null)
        if (!restoring) persist()
    }
    private fun invalidate(): Long {
        resolveJob?.cancel()
        startupJob?.cancel()
        val token = generation.incrementAndGet()
        fx {
            videoView?.mediaPlayer = null
            player?.dispose()
            player = null
            playerIsVideo = false
        }
        return token
    }
    private fun current(token: Long, action: () -> Unit) {
        scope.launch { if (generation.get() == token) action() }
    }
    private fun fail(token: Long, message: String) = current(token) {
        restoredPosition = state.value.positionMs
        invalidate()
        state.value = state.value.copy(phase = PlaybackPhase.IDLE, isPlaying = false, playWhenReady = false, errorMessage = message)
        persist(force = true)
    }
    override fun playTrack(track: PlaybackRequestTrack) = playQueue(listOf(track), 0)
    override fun playQueue(tracks: List<PlaybackRequestTrack>, startIndex: Int) {
        if (startIndex !in tracks.indices) return
        updateQueue(tracks); playQueueItem(startIndex)
    }
    override fun updateQueue(tracks: List<PlaybackRequestTrack>) {
        invalidate()
        restoredPosition = null
        this.tracks.clear(); this.tracks.addAll(tracks); index = -1
        state.value = PlaybackSnapshot.EMPTY.copy(repeatMode = state.value.repeatMode, shuffleEnabled = state.value.shuffleEnabled)
        navigator.replaceQueue(tracks.size, index, state.value.shuffleEnabled); publish()
    }
    override fun appendQueue(tracks: List<PlaybackRequestTrack>) {
        navigator.append(this.tracks.size, tracks.size, state.value.shuffleEnabled)
        this.tracks.addAll(tracks); publish()
    }
    override fun playQueueItem(index: Int) = startQueueItem(index, 0L)

    private fun startQueueItem(index: Int, resumeMs: Long) {
        val track = tracks.getOrNull(index) ?: return
        val token = invalidate()
        restoredPosition = null
        navigator.trackSelected(index, this.index, tracks.size, state.value.shuffleEnabled)
        this.index = index
        state.value = state.value.copy(track = PlaybackTrackSnapshot(track.id, track.title, track.artists, track.providerId, track.artworkUrl),
            phase = PlaybackPhase.BUFFERING, playWhenReady = true, isPlaying = false, positionMs = resumeMs,
            durationMs = track.durationMs, errorMessage = null, audioOutput = null)
        publish()
        resolveAndPrepare(track, token)
    }

    private fun resolveAndPrepare(track: PlaybackRequestTrack, token: Long, rejected: PlaybackAudioStream? = null) {
        resolveJob = scope.launch {
            val stream = try {
                withTimeoutOrNull(30_000L) {
                    when {
                        track.providerId == SelectedLocalAudio.PROVIDER_ID -> localAudio.resolve(track) ?: error("Local file not selected or unavailable")
                        track.providerId == DesktopOfflineAudio.PROVIDER_ID -> offlineAudio?.resolve(track) ?: error("Offline audio missing")
                        rejected != null -> resolver.resolveAfterFailure(track, rejected).getOrThrow()
                        else -> resolver.resolve(track).getOrThrow()
                    }
                } ?: error("Audio source resolution timed out")
            }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) { fail(token, "Audio source could not be resolved"); return@launch }
            if (generation.get() != token) return@launch
            val uri = runCatching { URI(stream.url) }.getOrNull()
            val permitted = uri != null && if (track.providerId == DesktopOfflineAudio.PROVIDER_ID)
                offlineAudio?.permits(track, uri) == true else localAudio.permits(track, uri)
            if (uri == null || !permitted) {
                fail(token, "Unsupported desktop audio source"); return@launch
            }
            fun decoderFailure(message: String) = current(token) {
                val local = track.providerId == SelectedLocalAudio.PROVIDER_ID || track.providerId == DesktopOfflineAudio.PROVIDER_ID
                if (rejected != null || local) {
                    fail(token, message)
                } else {
                    val retryToken = invalidate()
                    state.value = state.value.copy(phase = PlaybackPhase.BUFFERING, isPlaying = false, errorMessage = null)
                    resolveAndPrepare(track, retryToken, stream)
                }
            }
            startupJob = scope.launch {
                delay(20_000L)
                decoderFailure("Desktop media startup timed out")
            }
            fx {
                if (generation.get() != token) return@fx
                try {
                    val media = Media(uri.toASCIIString())
                    val next = MediaPlayer(media)
                    player = next
                    playerIsVideo = stream.mimeType.startsWith("video/")
                    if (playerIsVideo) videoView?.mediaPlayer = next
                    next.volume = volume
                    media.setOnError { decoderFailure("Media source unavailable") }
                    next.setOnError { decoderFailure("Desktop audio playback failed") }
                    next.setOnReady {
                        val duration = next.totalDuration.toMillis().takeIf { it.isFinite() && it > 0 }?.toLong()
                        current(token) {
                            startupJob?.cancel()
                            state.value = state.value.copy(phase = PlaybackPhase.READY, durationMs = duration ?: stream.durationMs ?: track.durationMs)
                            val target = state.value.positionMs.coerceIn(0L, state.value.durationMs?.coerceAtLeast(0L) ?: Long.MAX_VALUE)
                            val shouldPlay = state.value.playWhenReady
                            fx {
                                if (generation.get() == token) {
                                    if (target > 0L) next.seek(Duration.millis(target.toDouble()))
                                    if (shouldPlay) next.play()
                                }
                            }
                        }
                    }
                    next.setOnPlaying { current(token) { state.value = state.value.copy(isPlaying = true, phase = PlaybackPhase.READY) } }
                    next.setOnPaused { current(token) { state.value = state.value.copy(isPlaying = false) } }
                    next.setOnStalled { current(token) { state.value = state.value.copy(isPlaying = false, phase = PlaybackPhase.BUFFERING) } }
                    next.currentTimeProperty().addListener { _, _, time ->
                        val ms = time.toMillis()
                        if (ms.isFinite() && ms >= 0) current(token) {
                            if (state.value.phase == PlaybackPhase.BUFFERING && !state.value.isPlaying) return@current
                            state.value = state.value.copy(positionMs = ms.toLong())
                            persist()
                        }
                    }
                    next.setOnEndOfMedia {
                        current(token) {
                            if (sleepTimer.onTrackEnded()) {
                                state.value = state.value.copy(phase = PlaybackPhase.ENDED, isPlaying = false, playWhenReady = false)
                                return@current
                            }
                            if (state.value.repeatMode == PlaybackRepeatMode.ONE) playQueueItem(this@DesktopPlaybackTransport.index)
                            else {
                                val following = navigator.nextIndex(this@DesktopPlaybackTransport.index, tracks.size, true, state.value.repeatMode, state.value.shuffleEnabled)
                                if (following != null) playQueueItem(following)
                                else state.value = state.value.copy(phase = PlaybackPhase.ENDED, isPlaying = false, playWhenReady = false)
                            }
                        }
                    }
                } catch (_: Exception) { decoderFailure("Unsupported desktop media format") }
            }
        }
    }
    override fun togglePlayPause() { if (state.value.shouldPauseOnToggle()) pause() else play() }
    override fun play() {
        if (state.value.track == null) { playQueueItem(0); return }
        if (state.value.phase in listOf(PlaybackPhase.ENDED, PlaybackPhase.IDLE)) {
            startQueueItem(index, restoredPosition ?: 0L); return
        }
        state.value = state.value.copy(playWhenReady = true)
        val token = generation.get(); fx { if (generation.get() == token) player?.play() }
    }
    override fun pause() {
        state.value = state.value.copy(playWhenReady = false)
        persist(force = true)
        val token = generation.get(); fx { if (generation.get() == token) player?.pause() }
    }
    override fun seekTo(positionMs: Long) {
        val target = positionMs.coerceIn(0, state.value.durationMs?.coerceAtLeast(0) ?: Long.MAX_VALUE)
        userChangedPlayback = true
        state.value = state.value.copy(positionMs = target)
        if (restoredPosition != null) restoredPosition = target
        persist(force = true)
        val token = generation.get(); fx { if (generation.get() == token) player?.seek(Duration.millis(target.toDouble())) }
    }
    override fun requestSkip(forward: Boolean) {
        navigator.nextIndex(index, tracks.size, forward, state.value.repeatMode, state.value.shuffleEnabled)?.let(::playQueueItem)
    }
    override fun setRepeatMode(mode: PlaybackRepeatMode) { state.value = state.value.copy(repeatMode = mode); publish() }
    override fun setShuffleEnabled(enabled: Boolean) {
        navigator.setShuffleEnabled(enabled, tracks.size, index)
        state.value = state.value.copy(shuffleEnabled = enabled); publish()
    }
    override fun moveQueueItem(fromIndex: Int, toIndex: Int) {
        if (fromIndex !in tracks.indices || toIndex !in tracks.indices || fromIndex == toIndex) return
        val order = moveQueueIndices(tracks.indices.toList(), fromIndex, toIndex)
        val moved = tracks.removeAt(fromIndex); tracks.add(toIndex, moved)
        navigator.move(fromIndex, toIndex, tracks.size, state.value.shuffleEnabled)
        index = order.indexOf(index); publish()
    }
    override fun removeQueueItem(index: Int) {
        if (index !in tracks.indices) return
        val active = index == this.index
        tracks.removeAt(index); navigator.remove(index, tracks.size, state.value.shuffleEnabled)
        if (active) {
            restoredPosition = null
            invalidate(); this.index = -1
            state.value = PlaybackSnapshot.EMPTY.copy(repeatMode = state.value.repeatMode, shuffleEnabled = state.value.shuffleEnabled)
        } else if (index < this.index) this.index--
        publish()
        if (active && tracks.isNotEmpty()) playQueueItem(index.coerceAtMost(tracks.lastIndex))
    }
    override fun removeQueueItemsAfterCurrent() {
        val size = (index + 1).coerceIn(0, tracks.size)
        tracks.subList(size, tracks.size).clear()
        navigator.truncate(size, state.value.shuffleEnabled); publish()
    }
    override fun release() { sleepTimer.release(); invalidate(); localAudio.clear(); scope.cancel() }
}
