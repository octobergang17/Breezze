@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package com.convx.music.client.ios

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.ComposeUIViewController
import androidx.room.Room
import com.convx.music.client.ios.avplayercompat.convx_av_player_current_time_seconds
import com.convx.music.client.ios.equalizeraudiotapcompat.convx_av_player_analysis_sample_rate
import com.convx.music.playback.AudioStreamResolver
import com.convx.music.playback.PlaybackAudioStream
import com.convx.music.playback.PlaybackPhase
import com.convx.music.playback.PlaybackRequestTrack
import com.convx.music.playback.data.PlaybackSettingsDatabase
import com.convx.music.playback.data.RoomPlaybackCheckpointRepository
import com.convx.music.playback.data.RoomPlaybackSettingsRepository
import com.convx.music.playback.data.RoomPlaybackTrackAnalysisRepository
import com.convx.music.playback.data.buildPlaybackSettingsDatabase
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeout
import platform.Foundation.NSFileManager
import platform.Foundation.NSTemporaryDirectory
import platform.Foundation.NSURL
import platform.Foundation.NSUUID
import platform.posix.fflush
import kotlin.math.abs

/**
 * Opt-in simulator acceptance host, invoked only by the Swift simulator flag.
 * Uses the production offline store, resolver, controller and video surface,
 * with an isolated temporary database and no external provider access.
 */
fun iosLocalMediaProbeController(
    videoPath: String,
    audioPath: String,
    contentReadyListener: IosContentReadyListener,
) = ComposeUIViewController {
    val root = remember {
        probeLog("BREEZZE_LOCAL_MEDIA_STAGE setup")
        val path = "${NSTemporaryDirectory()}/breezze-media-probe-${NSUUID().UUIDString}"
        check(NSFileManager.defaultManager.createDirectoryAtPath(
            path, withIntermediateDirectories = true, attributes = null, error = null,
        ))
        path
    }
    val database = remember {
        buildPlaybackSettingsDatabase(Room.databaseBuilder<PlaybackSettingsDatabase>("$root/settings.db"))
    }
    val offline = remember { IosOfflineAudio("$root/media") }
    val controller = remember {
        val noNetwork = object : AudioStreamResolver {
            override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> =
                error("The local media probe must not resolve remote media")
        }
        IosPlaybackController(
            IosOfflineResolver(offline, noNetwork),
            RoomPlaybackSettingsRepository(database.playbackSettingsDao()),
            RoomPlaybackCheckpointRepository(database.playbackCheckpointDao()),
            RoomPlaybackTrackAnalysisRepository(database.playbackTrackAnalysisDao()),
        )
    }
    DisposableEffect(controller) {
        onDispose {
            controller.release()
            database.close()
        }
    }
    val player by controller.videoPlayer.collectAsState()
    val surface = remember { ProbeVideoSurface() }
    var message by remember { mutableStateOf("Checking Breezze local media") }
    Column(Modifier.fillMaxSize().background(Color.Black)) {
        player?.let { current ->
            IosVideoSurface(current, Modifier.fillMaxWidth().height(220.dp), onViewCreated = {
                surface.view = it
            })
        }
        BasicText(message, style = TextStyle(color = Color.White))
    }
    LaunchedEffect(controller) {
        withFrameNanos { }
        contentReadyListener.onContentReady()
        var stage = "import"
        fun advance(next: String) {
            stage = next
            probeLog("BREEZZE_LOCAL_MEDIA_STAGE $stage")
        }
        try {
            withTimeout(45_000L) {
                advance("import")
                val video = offline.importFile(NSURL.fileURLWithPath(videoPath))
                val audio = offline.importFile(NSURL.fileURLWithPath(audioPath))
                check(video.providerId == IosOfflineAudio.VIDEO_PROVIDER_ID)
                check(audio.providerId == IosOfflineAudio.PROVIDER_ID)
                check(offline.list().toSet() == setOf(video, audio))
                advance("video-readiness")
                probeLog("BREEZZE_LOCAL_MEDIA_VIDEO_START")
                controller.playTrack(video)
                awaitProbe {
                    val current = controller.videoPlayer.value
                    val snapshot = controller.playbackSnapshot.value
                    check(snapshot.track?.id != video.id || snapshot.phase != PlaybackPhase.ENDED) {
                        "Video ended before the native rendering surface became ready"
                    }
                    current != null && surface.view?.isReadyFor(current) == true &&
                        snapshot.track?.id == video.id && snapshot.positionMs >= 500L
                }
                val active = requireNotNull(controller.videoPlayer.value)
                val activeSurface = requireNotNull(surface.view)
                check(convx_av_player_analysis_sample_rate(active) == 0.0) {
                    "Local video must not install the audio analysis tap"
                }
                val before = convx_av_player_current_time_seconds(active)
                probeLog("BREEZZE_LOCAL_MEDIA_VIDEO_READY")
                advance("video-clock")
                delay(1_500L)
                check(convx_av_player_current_time_seconds(active) - before > 0.5)
                advance("pause")
                controller.pause()
                delay(300L)
                val paused = convx_av_player_current_time_seconds(active)
                delay(700L)
                check(abs(convx_av_player_current_time_seconds(active) - paused) < 0.15)
                advance("seek")
                controller.seekTo(5_000L)
                awaitProbe { abs(convx_av_player_current_time_seconds(active) - 5.0) < 0.25 }
                advance("resume")
                controller.play()
                awaitProbe { convx_av_player_current_time_seconds(active) > 5.5 }
                check(activeSurface.isReadyFor(active))
                advance("video-completion")
                awaitProbe { controller.playbackSnapshot.value.phase == PlaybackPhase.ENDED }
                advance("seek-after-completion")
                controller.seekTo(5_000L)
                val scrubbed = controller.playbackSnapshot.value
                check(scrubbed.phase == PlaybackPhase.READY && !scrubbed.playWhenReady && !scrubbed.isPlaying)
                check(scrubbed.positionMs == 5_000L && controller.videoPlayer.value === active)
                awaitProbe { abs(convx_av_player_current_time_seconds(active) - 5.0) < 0.25 }
                controller.play()
                check(controller.playbackSnapshot.value.phase == PlaybackPhase.READY)
                awaitProbe {
                    val snapshot = controller.playbackSnapshot.value
                    snapshot.isPlaying && snapshot.positionMs > 5_500L &&
                        convx_av_player_current_time_seconds(active) > 5.5 && activeSurface.isReadyFor(active)
                }
                advance("audio-switch")
                probeLog("BREEZZE_LOCAL_MEDIA_AUDIO_SWITCH")
                controller.playTrack(audio)
                awaitProbe {
                    val snapshot = controller.playbackSnapshot.value
                    snapshot.track?.id == audio.id && snapshot.positionMs >= 500L &&
                        controller.videoPlayer.value == null && activeSurface.isReleased &&
                        convx_av_player_analysis_sample_rate(active) > 0.0
                }
                controller.pause()
                message = "Local media probe passed"
                probeLog("BREEZZE_LOCAL_MEDIA_PROBE PASS video-ready clock pause seek resume completion seek-after-completion audio-switch release audio-analysis")
            }
        } catch (timeout: TimeoutCancellationException) {
            message = "Local media probe timed out"
            val snapshot = controller.playbackSnapshot.value
            val current = controller.videoPlayer.value
            val surfaceReady = current != null && surface.view?.isReadyFor(current) == true
            probeLog("BREEZZE_LOCAL_MEDIA_PROBE FAIL timeout stage=$stage phase=${snapshot.phase} " +
                "positionMs=${snapshot.positionMs} videoAvailable=${current != null} " +
                "surfaceCreated=${surface.view != null} surfaceReady=$surfaceReady")
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            message = "Local media probe failed"
            val snapshot = controller.playbackSnapshot.value
            val current = controller.videoPlayer.value
            val surfaceReady = current != null && surface.view?.isReadyFor(current) == true
            probeLog("BREEZZE_LOCAL_MEDIA_PROBE FAIL stage=$stage error=${failure::class.simpleName} " +
                "phase=${snapshot.phase} positionMs=${snapshot.positionMs} videoAvailable=${current != null} " +
                "surfaceCreated=${surface.view != null} surfaceReady=$surfaceReady")
        }
    }
}

// UIKit's deferred interop factory and the probe coroutine both run on the main thread.
private class ProbeVideoSurface(var view: VideoLayerView? = null)

private suspend fun awaitProbe(condition: () -> Boolean) {
    while (!condition()) delay(100)
}

private fun probeLog(message: String) {
    println(message)
    fflush(null)
}
