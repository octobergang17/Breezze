package com.music.innertube

import com.convx.music.catalog.MusicCatalogRepository
import com.convx.music.playback.AudioStreamResolver
import com.convx.music.playback.PlaybackAudioStream
import com.convx.music.playback.PlaybackRequestTrack
import com.music.innertube.catalog.InnertubeMusicCatalogRepository
import kotlinx.coroutines.runBlocking
import org.koin.dsl.koinApplication
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

class InnertubeDataModuleTest {
    @Test fun catalogDiscoveryDoesNotRegisterRawPlaybackAndTheHostCanSupplyPlayback() = runBlocking {
        val approved = PlaybackAudioStream("https://media.example/recording.mp3", "audio/mpeg", 120_000L, 128_000)
        val app = koinApplication {
            modules(innertubeDataModule { fallback ->
                object : AudioStreamResolver {
                    override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> =
                        if (track.providerId == "approved_source") Result.success(approved) else fallback.resolve(track)
                }
            })
        }
        try {
            assertIs<InnertubeMusicCatalogRepository>(app.koin.get<MusicCatalogRepository>())
            assertNull(app.koin.getOrNull<InnertubeAudioStreamResolver>())
            val resolver = app.koin.get<AudioStreamResolver>()
            val catalog = PlaybackRequestTrack("youtube_music", "recording", "Recording", listOf("Artist"))
            assertTrue(resolver.resolve(catalog).isFailure)
            assertEquals(approved, resolver.resolve(catalog.copy(providerId = "approved_source")).getOrThrow())
        } finally {
            app.close()
        }
    }
}
