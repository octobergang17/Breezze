package com.convx.music.playback

import androidx.media3.common.Player
import java.lang.reflect.Proxy
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SleepTimerTest {
    @Test
    fun endOfTrackTimerBlocksCrossfadeUntilPlaybackEndsOrItIsCleared() = runBlocking {
        var pauses = 0
        val player = Proxy.newProxyInstance(Player::class.java.classLoader, arrayOf(Player::class.java)) { _, method, _ ->
            check(method.name == "pause")
            pauses++
            null
        } as Player
        val timer = SleepTimer(this, player)
        assertTrue(timer.allowsCrossfade)
        timer.start(-1)
        assertFalse(timer.allowsCrossfade)

        timer.onMediaItemTransition(null, Player.MEDIA_ITEM_TRANSITION_REASON_SEEK)
        timer.onMediaItemTransition(null, Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED)

        assertEquals(0, pauses)
        assertTrue(timer.sharedPolicy.state.value.pauseWhenTrackEnds)
        assertFalse(timer.allowsCrossfade)

        timer.onMediaItemTransition(null, Player.MEDIA_ITEM_TRANSITION_REASON_AUTO)
        timer.onPlaybackStateChanged(Player.STATE_ENDED)

        assertEquals(1, pauses)
        assertFalse(timer.sharedPolicy.state.value.isActive)
        assertTrue(timer.allowsCrossfade)

        timer.start(-1)
        timer.clear()
        timer.onMediaItemTransition(null, Player.MEDIA_ITEM_TRANSITION_REASON_AUTO)

        assertEquals(1, pauses)
        assertTrue(timer.allowsCrossfade)
    }
}
