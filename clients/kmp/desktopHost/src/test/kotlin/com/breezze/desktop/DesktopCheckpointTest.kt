package com.breezze.desktop

import com.convx.music.playback.*
import kotlin.test.Test
import kotlin.test.assertEquals

class DesktopCheckpointTest {
    private val remote = PlaybackRequestTrack("youtube_music", "remote", "Remote", emptyList(), 20_000L)
    private val local = PlaybackRequestTrack(SelectedLocalAudio.PROVIDER_ID, "session-only", "Local", emptyList())

    @Test fun removesSessionOnlyLocalIdentitiesAndRemapsRemoteSelection() {
        val original = PlaybackCheckpoint(listOf(local, remote), 1, 5000L, PlaybackRepeatMode.ALL, true)
        val restored = desktopCheckpoint(original)
        assertEquals(listOf(remote), restored.queue)
        assertEquals(0, restored.currentIndex)
        assertEquals(5000L, restored.positionMs)
        assertEquals(PlaybackRepeatMode.ALL, restored.repeatMode)
        assertEquals(true, restored.shuffleEnabled)
    }

    @Test fun dropsLocalSelectionWithoutAssigningItsPlayheadToAnotherTrack() {
        val restored = desktopCheckpoint(PlaybackCheckpoint(listOf(remote, local), 1, 10000L))
        assertEquals(listOf(remote), restored.queue)
        assertEquals(-1, restored.currentIndex)
        assertEquals(0L, restored.positionMs)
    }
}
