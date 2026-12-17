package com.music.innertube

import com.convx.music.playback.PlaybackRequestTrack
import com.convx.music.playback.AudioStreamResolver
import com.music.innertube.models.ResponseContext
import com.music.innertube.models.YouTubeClient
import com.music.innertube.models.response.PlayerResponse
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.koin.dsl.koinApplication
import kotlin.test.assertEquals
import kotlin.test.assertIs

class InnertubeAudioStreamResolverAuthorizationTest {
    @Test
    fun nativeGraphDoesNotResolveBuiltInYouTubeMediaWithoutAnAgreement(): Unit = runBlocking {
        val application = koinApplication { modules(innertubeDataModule()) }
        try {
            val resolver = application.koin.get<AudioStreamResolver>()
            assertIs<YouTubeNativeMediaUnavailable>(resolver.resolve(track).exceptionOrNull())
        } finally {
            application.close()
        }
    }

    @Test
    fun providerDenialDoesNotProbeOrTryAnotherClient() = runBlocking {
        val repository = Repository(listOf("LOGIN_REQUIRED"))

        val result = InnertubeAudioStreamResolver(repository).resolve(track)

        assertIs<YouTubePlaybackDenied>(result.exceptionOrNull())
        assertEquals(1, repository.playerCalls)
        assertEquals(0, repository.probeCalls)
    }

    @Test
    fun streamDenialDoesNotTryAnotherClient() = runBlocking {
        val repository = Repository(listOf("OK"), listOf(AudioStreamProbeResult.AUTHORIZATION_DENIED))

        val result = InnertubeAudioStreamResolver(repository).resolve(track)

        assertIs<YouTubePlaybackDenied>(result.exceptionOrNull())
        assertEquals(1, repository.playerCalls)
        assertEquals(1, repository.probeCalls)
    }

    @Test
    fun playerHttpDenialDoesNotTryAnotherClient() = runBlocking {
        val repository = Repository(listOf("HTTP_DENIED"))

        val result = InnertubeAudioStreamResolver(repository).resolve(track)

        assertIs<YouTubePlaybackDenied>(result.exceptionOrNull())
        assertEquals(1, repository.playerCalls)
        assertEquals(0, repository.probeCalls)
    }

    @Test
    fun transportFailureStillAllowsAnotherAuthorizedFormat() = runBlocking {
        val repository = Repository(
            listOf("OK", "OK"),
            listOf(AudioStreamProbeResult.UNAVAILABLE, AudioStreamProbeResult.RANGE_READABLE),
        )

        val result = InnertubeAudioStreamResolver(repository).resolve(track)

        assertEquals(mediaUrl, result.getOrThrow().url)
        assertEquals(2, repository.playerCalls)
        assertEquals(2, repository.probeCalls)
    }

    private class Repository(
        private val statuses: List<String>,
        private val probes: List<AudioStreamProbeResult> = emptyList(),
    ) : InnertubeRepository by YouTube {
        override var cookie: String? = null
        var playerCalls = 0
        var probeCalls = 0

        override suspend fun player(
            videoId: String, playlistId: String?, client: YouTubeClient, signatureTimestamp: Int?, poToken: String?,
        ): Result<PlayerResponse> {
            val status = statuses[playerCalls++]
            if (status == "HTTP_DENIED") return Result.failure(YouTubePlaybackDenied())
            return Result.success(PlayerResponse(
                responseContext = ResponseContext(null, null),
                playabilityStatus = PlayerResponse.PlayabilityStatus(status, null),
                playerConfig = null,
                streamingData = if (status == "OK") PlayerResponse.StreamingData(null, listOf(format), 600) else null,
                videoDetails = null,
                playbackTracking = null,
            ))
        }

        override suspend fun probeAudioStream(url: String, contentLength: Long?): AudioStreamProbeResult =
            probes[probeCalls++]
    }

    private companion object {
        const val mediaUrl = "https://media.example.invalid/audio"
        val track = PlaybackRequestTrack("youtube", "testMediaId", "Fixture", listOf("Fixture"), durationMs = 120_000)
        val format = PlayerResponse.StreamingData.Format(
            itag = 140,
            url = mediaUrl,
            mimeType = "audio/mp4",
            bitrate = 128_000,
            width = null,
            height = null,
            contentLength = 1_920_000,
            quality = "medium",
            fps = null,
            qualityLabel = null,
            averageBitrate = null,
            audioQuality = null,
            approxDurationMs = "120000",
            audioSampleRate = null,
            audioChannels = null,
            loudnessDb = null,
            lastModified = null,
            signatureCipher = null,
            cipher = null,
            audioTrack = null,
        )
    }
}
