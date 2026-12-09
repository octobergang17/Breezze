package com.convx.music.data.settings

import org.junit.Assert.assertEquals
import org.junit.Test

class BitChordSettingsLinkageTest {
    @Test fun originalSettingsTypesAreUsedByPlaybackState() {
        val original: com.music.bitchord.data.settings.SmartAnalysis = PlaybackSettings.smartAnalysis.value
        assertEquals(com.music.bitchord.data.settings.TrackAnalysisState.WAITING, original.current)
        assertEquals(com.music.bitchord.data.settings.TrackAnalysisState.WAITING, original.next)
        val next: SmartAnalysis = original.copy(next = TrackAnalysisState.REFINING)
        assertEquals(com.music.bitchord.data.settings.TrackAnalysisState.REFINING, next.next)
    }
}
