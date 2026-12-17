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

    @Test
    fun localHistoryStaysOnDevice() {
        for (volume in listOf("external", "external_primary", "025C-19AF")) {
            val local = "content://media/$volume/audio/media/123"
            val selected = wrappedConclusionTrack(listOf(local, "m_X-a1089Az"))
            assertEquals(local, selected)
            assertEquals(WrappedClipSource.MEDIA_STORE, wrappedClipSource(requireNotNull(selected)))
        }
    }

    @Test
    fun onlyProviderIdsReachTheRemoteResolver() {
        assertEquals(WrappedClipSource.YOUTUBE, wrappedClipSource("m_X-a1089Az"))
        for (id in listOf("", " ", "content://private/audio/12", "file:///storage/music", "network://song", "https://example.org/media", "m_X-a1089A")) {
            assertNull(wrappedClipSource(id))
        }
    }
}
