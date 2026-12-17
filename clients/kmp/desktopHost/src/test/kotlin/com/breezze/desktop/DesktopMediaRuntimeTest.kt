package com.breezze.desktop

import com.convx.music.playback.*
import javafx.application.Platform
import javafx.embed.swing.JFXPanel
import javafx.scene.layout.StackPane
import javafx.scene.media.MediaView
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import org.junit.Assume.assumeTrue
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.PI
import kotlin.math.sin
import kotlin.test.*

/** Real JavaFX decoder/transport, using generated PCM instead of copyrighted recordings. */
class DesktopMediaRuntimeTest {
    @Test fun localAudioAdvancesPausesSeeksAndStopsAtTrackEnd() {
        assumeTrue(System.getenv("BREEZZE_DESKTOP_MEDIA_TEST") == "1")
        val startup = DesktopMediaStartup()
        val first = Files.createTempFile("breezze-tone-a-", ".wav")
        val second = Files.createTempFile("breezze-tone-b-", ".wav")
        val offlineDirectory = Files.createTempDirectory("breezze-offline-runtime")
        try {
            runBlocking {
                val firstLaunch = async { startup.awaitReady() }
                val concurrentLaunch = async { startup.awaitReady() }
                assertTrue(firstLaunch.await(), "Desktop media startup timed out")
                assertTrue(concurrentLaunch.await(), "Concurrent initialization did not see readiness")
            }
            writeTone(first, 440.0)
            writeTone(second, 660.0)
            val saved = DesktopOfflineAudio(offlineDirectory).importFile(second)
            Files.delete(second)
            val reopenedOffline = DesktopOfflineAudio(offlineDirectory)
            val networkCalls = AtomicInteger()
            val resolver = object : AudioStreamResolver {
                override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> {
                    networkCalls.incrementAndGet()
                    return Result.failure(IllegalStateException("Remote resolver must not be used"))
                }
            }
            val settings = object : PlaybackSettingsRepository {
                private val state = MutableStateFlow(PlaybackSettings())
                override fun observeSettings() = state
                override suspend fun getSettings() = state.value
                override suspend fun updateSettings(transform: (PlaybackSettings) -> PlaybackSettings): PlaybackSettings {
                    state.value = transform(state.value).normalized()
                    return state.value
                }
            }
            runBlocking {
                val transport = withContext(Dispatchers.Main) { DesktopPlaybackTransport(resolver, settings, offlineAudio = reopenedOffline) }
                try {
                    suspend fun await(predicate: (PlaybackSnapshot) -> Boolean): PlaybackSnapshot {
                        val result = withTimeout(20_000) {
                            transport.playbackSnapshot.first { it.errorMessage != null || predicate(it) }
                        }
                        assertNull(result.errorMessage)
                        return result
                    }
                    withContext(Dispatchers.Main) { transport.playLocalFile(first) }
                    val playing = await { it.isPlaying && it.positionMs >= 150 }
                    assertEquals(first.fileName.toString(), playing.track?.title)
                    assertTrue((playing.durationMs ?: 0L) >= 7_500L)
                    withContext(Dispatchers.Main) { transport.pause() }
                    await { !it.isPlaying && !it.playWhenReady }
                    withContext(Dispatchers.Main) { transport.seekTo(3_000L); transport.play() }
                    await { it.isPlaying && it.positionMs in 2_900L..7_900L }
                    withContext(Dispatchers.Main) {
                        transport.sleepTimer.start(-1)
                        transport.seekTo(7_000L)
                    }
                    await { it.phase == PlaybackPhase.ENDED && !it.isPlaying && !it.playWhenReady }
                    assertFalse(transport.sleepTimer.state.value.isActive)
                    withContext(Dispatchers.Main) { transport.playTrack(saved) }
                    await { it.track?.title == second.fileName.toString() && it.isPlaying && it.positionMs >= 150 }
                    assertEquals(0, networkCalls.get())

                    // CI supplies a generated, non-copyrighted video fixture.
                    val video = Path.of(requireNotNull(System.getenv("BREEZZE_VIDEO_FIXTURE")))
                    assertTrue(Files.isRegularFile(video))
                    val panel = withContext(Dispatchers.Main) {
                        JFXPanel().also { transport.attachVideo(it) }
                    }
                    try {
                        withContext(Dispatchers.Main) { transport.playLocalVideo(video) }
                        await { it.track?.title == video.fileName.toString() && it.isPlaying && it.positionMs >= 150 }
                        val decodedVideo = CompletableDeferred<Boolean>()
                        Platform.runLater {
                            try {
                                val view = (panel.scene.root as StackPane).children.single() as MediaView
                                val media = view.mediaPlayer?.media
                                decodedVideo.complete(media != null && media.width > 0 && media.height > 0)
                            } catch (error: Exception) { decodedVideo.completeExceptionally(error) }
                        }
                        assertTrue(withTimeout(10_000L) { decodedVideo.await() })
                        withContext(Dispatchers.Main) { transport.pause() }
                        await { !it.isPlaying && !it.playWhenReady }
                        assertEquals(0, networkCalls.get())
                    } finally {
                        withContext(Dispatchers.Main) { transport.detachVideo(panel) }
                    }
                } finally {
                    withContext(Dispatchers.Main) { transport.release() }
                }
            }
        } finally {
            startup.close()
            Files.deleteIfExists(first)
            Files.deleteIfExists(second)
            offlineDirectory.toFile().deleteRecursively()
        }
    }

    private fun writeTone(path: Path, hz: Double) {
        val sampleRate = 44_100
        val samples = sampleRate * 8
        val bytes = samples * 2
        val buffer = ByteBuffer.allocate(44 + bytes).order(ByteOrder.LITTLE_ENDIAN)
        buffer.put("RIFF".toByteArray()).putInt(36 + bytes).put("WAVE".toByteArray())
        buffer.put("fmt ".toByteArray()).putInt(16).putShort(1).putShort(1)
        buffer.putInt(sampleRate).putInt(sampleRate * 2).putShort(2).putShort(16)
        buffer.put("data".toByteArray()).putInt(bytes)
        repeat(samples) { i ->
            buffer.putShort((sin(2.0 * PI * hz * i / sampleRate) * 1200).toInt().toShort())
        }
        Files.write(path, buffer.array())
    }
}
