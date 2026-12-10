package com.convx.music.data.settings

import org.junit.Assert.assertEquals
import org.junit.Test

class BitChordSettingsLinkageTest {
    @Test fun originalAutomixInferenceBudgetAndPreferenceKeyAreStable() {
        val modes = com.music.bitchord.data.settings.AutomixPerformanceMode.entries
        assertEquals(listOf(1, 2, 4), modes.map { it.inferenceThreads })
        assertEquals(listOf(true, false, false), modes.map { it.yieldsToPlayback })
        assertEquals("automix_performance_mode", com.convx.music.constants.AutomixPerformanceModeKey.name)
        assertEquals(modes.first(), com.music.bitchord.data.settings.AutomixPerformanceMode.valueOf("EFFICIENT"))
    }

    @Test fun originalSettingsTypesAreUsedByPlaybackState() {
        val original: com.music.bitchord.data.settings.SmartAnalysis = PlaybackSettings.smartAnalysis.value
        assertEquals(com.music.bitchord.data.settings.TrackAnalysisState.WAITING, original.current)
        assertEquals(com.music.bitchord.data.settings.TrackAnalysisState.WAITING, original.next)
        val next: SmartAnalysis = original.copy(next = TrackAnalysisState.REFINING)
        assertEquals(com.music.bitchord.data.settings.TrackAnalysisState.REFINING, next.next)
    }

    @Test fun originalLibraryViewTypeIsUsedByConvxPreferences() {
        val original: com.music.bitchord.data.settings.LibraryViewType =
            com.convx.music.constants.LibraryViewType.GRID
        assertEquals(listOf("LIST", "GRID"), com.convx.music.constants.LibraryViewType.entries.map { it.name })
        assertEquals(original, com.convx.music.constants.LibraryViewType.valueOf("GRID"))
        assertEquals("artistViewType", com.convx.music.constants.ArtistViewTypeKey.name)
        assertEquals("albumViewType", com.convx.music.constants.AlbumViewTypeKey.name)
        assertEquals("playlistViewType", com.convx.music.constants.PlaylistViewTypeKey.name)
    }
}
