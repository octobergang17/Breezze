package com.convx.music.ui.screens.wrapped

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WrappedTrackSelectionTest {
    @Test
    fun conclusionUsesTheFirstRealTopTrack() {
        assertEquals("listener-top-song", wrappedConclusionTrack(listOf("", "listener-top-song", "listener-second")))
    }

    @Test
    fun conclusionHasNoAudioWhenThereIsNoListeningHistory() {
        assertNull(wrappedConclusionTrack(emptyList()))
        assertNull(wrappedConclusionTrack(listOf("", "  ")))
    }
}
