package com.convx.music.utils

import com.music.innertube.YouTubePlaybackDenied
import com.music.innertube.isYouTubePlaybackAuthorizationDenied
import com.music.innertube.requireYouTubePlaybackAuthorization
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class YouTubePlaybackAuthorizationTest {
    @Test
    fun onlyExplicitPlaybackAuthorizationIsAccepted() {
        requireYouTubePlaybackAuthorization("OK")
        listOf("LOGIN_REQUIRED", "AGE_CHECK_REQUIRED", "AGE_VERIFICATION_REQUIRED", "CONTENT_CHECK_REQUIRED",
            "UNPLAYABLE", "ERROR", "LIVE_STREAM_OFFLINE", "", "unknown").forEach { status ->
            assertThrows(YouTubePlaybackDenied::class.java) { requireYouTubePlaybackAuthorization(status) }
        }
    }

    @Test
    fun streamAuthorizationDenialsAreDistinctFromTransportFailures() {
        listOf(401, 403, 451).forEach { assertTrue(isYouTubePlaybackAuthorizationDenied(it)) }
        listOf(200, 206, 404, 416, 429, 500, 503).forEach { assertFalse(isYouTubePlaybackAuthorizationDenied(it)) }
    }
}
