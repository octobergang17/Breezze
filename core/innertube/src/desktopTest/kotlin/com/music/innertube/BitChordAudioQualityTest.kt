package com.music.innertube

import com.music.bitchord.data.settings.AudioQuality
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class BitChordAudioQualityTest {
    @Test fun lowQualityEnforcesOriginalBitChordBitrateCeiling() {
        assertTrue(AudioQuality.LOW.allowsCatalogBitrate(64_000))
        assertFalse(AudioQuality.LOW.allowsCatalogBitrate(64_001))
        assertFalse(AudioQuality.LOW.allowsCatalogBitrate(0))
        assertTrue(AudioQuality.LOSSLESS.allowsCatalogBitrate(320_000))
    }
}
