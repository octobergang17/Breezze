package com.breezze.desktop

import com.convx.music.modules.DesktopModuleStore
import com.convx.music.modules.ModuleEnvironment
import com.convx.music.modules.ModuleAudioStreamResolver
import com.convx.music.playback.AudioStreamResolver
import com.convx.music.playback.PlaybackAudioStream
import com.convx.music.playback.PlaybackRequestTrack
import kotlinx.coroutines.runBlocking
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class DesktopProviderRoutingTest {
    @Test fun freshDesktopUsesExistingResolverAndDoesNotInstallSources() = runBlocking {
        val directory = Files.createTempDirectory("breezze-modules")
        val path = directory.resolve("modules.json")
        val environment = ModuleEnvironment(DesktopModuleStore(path))
        try {
            val expected = PlaybackAudioStream("https://example.test/audio.mp3", "audio/mpeg", 1000L, 128000)
            val track = PlaybackRequestTrack("youtube_music", "test-recording", "Test", listOf("Artist"))
            var calls = 0
            val resolver = ModuleAudioStreamResolver(environment.repository, object : AudioStreamResolver {
                override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> {
                    calls++
                    return Result.success(expected)
                }
            })
            assertEquals(expected, resolver.resolve(track).getOrThrow())
            assertEquals(1, calls)
            assertTrue(environment.repository.preferences.value.enabled.isEmpty())
            assertTrue(resolver.resolve(track.copy(providerId = "spine:%%%")).isFailure)
            assertEquals(1, calls)
        } finally {
            environment.close()
            Files.deleteIfExists(path)
            Files.deleteIfExists(directory)
        }
    }
}
