package com.convx.music.playback

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class NativeAudioCapabilitiesTest {
    private fun stream(mime: String) = PlaybackAudioStream("https://example.test/audio", mime, null, 0)
    @Test fun rejectsUnsupportedTransportsAndDesktopCodecs() {
        assertTrue(NativeAudioCapabilities.desktop(stream("audio/mp4; codecs=\"mp4a.40.2\"")))
        assertFalse(NativeAudioCapabilities.desktop(stream("audio/mp4; codecs=\"alac\"")))
        assertFalse(NativeAudioCapabilities.desktop(stream("audio/flac")))
        assertFalse(NativeAudioCapabilities.desktop(stream("audio/webm")))
        assertFalse(NativeAudioCapabilities.ios(stream("application/dash+xml")))
        assertTrue(NativeAudioCapabilities.ios(stream("audio/flac")))
        assertTrue(NativeAudioCapabilities.ios(stream("application/vnd.apple.mpegurl")))
    }
}
