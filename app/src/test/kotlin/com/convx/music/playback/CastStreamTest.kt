package com.convx.music.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CastStreamTest {
    private val signed = "https://example.org/stream?id=abc%2F123&part=1"

    @Test
    fun preservesTheResolvedUrlAndMediaTypeForExtensionlessStreams() {
        for (type in listOf("audio/mpeg", "audio/flac", "audio/ogg", "audio/mp4", "audio/webm")) {
            val stream = requireNotNull(CastStream.fromPlayback(signed, "$type; codecs=\"opus\"", false, false))
            assertEquals(type, stream.mimeType)
            assertEquals(signed, stream.url)
        }
    }

    @Test
    fun manifestsOverrideTheUnderlyingAudioCodec() {
        assertEquals("application/dash+xml", CastStream.fromPlayback(signed, "audio/mp4", true, false)?.mimeType)
        assertEquals("application/x-mpegurl", CastStream.fromPlayback(signed, "audio/mpeg", false, true)?.mimeType)
        assertNull(CastStream.fromPlayback(signed, "audio/mp4", true, true))
    }

    @Test
    fun neverSendsLocalMediaCredentialsOrMalformedUrisToTheReceiver() {
        for (url in listOf("file:///track.mp3", "content://media/audio", "https://user:pass@example.org/track", "http:/missing", "bad uri")) {
            assertNull(CastStream.fromPlayback(url, "audio/mpeg", false, false))
        }
    }

    @Test
    fun refusesUnsupportedContentInsteadOfAdvertisingMp4() {
        for (type in listOf("", "text/html", "audio/", "audio/mpeg\r\ninvalid")) {
            assertNull(CastStream.fromPlayback(signed, type, false, false))
        }
    }
}
