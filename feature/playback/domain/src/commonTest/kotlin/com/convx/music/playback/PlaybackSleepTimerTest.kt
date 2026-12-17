package com.convx.music.playback

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class PlaybackSleepTimerTest {
    @Test
    fun delayedDispatchDoesNotExtendTheDeadline() = runTest {
        var dispatchDelayMs = 0L
        var pauses = 0
        val timer = PlaybackSleepTimer(this, { currentTime + dispatchDelayMs }) { pauses++ }

        timer.start(5)
        dispatchDelayMs = 120_000L
        runCurrent()

        assertEquals(180_000L, timer.remainingMillis())
        advanceTimeBy(179_999L)
        assertEquals(0, pauses)
        advanceTimeBy(1L)
        runCurrent()
        assertEquals(1, pauses)
        assertNull(timer.remainingMillis())
        assertFalse(timer.state.value.isActive)
    }

    @Test
    fun replacingAndClearingATimerCancelsThePreviousDeadline() = runTest {
        var pauses = 0
        val timer = PlaybackSleepTimer(this, { currentTime }) { pauses++ }

        timer.start(5)
        advanceTimeBy(60_000L)
        timer.start(10)
        advanceTimeBy(240_000L)
        runCurrent()
        assertEquals(0, pauses)
        assertEquals(360_000L, timer.remainingMillis())

        timer.clear()
        advanceTimeBy(360_000L)
        runCurrent()
        assertEquals(0, pauses)
        assertFalse(timer.state.value.isActive)
    }

    @Test
    fun endOfTrackPausesExactlyOnce() = runTest {
        var pauses = 0
        val timer = PlaybackSleepTimer(this, { currentTime }) { pauses++ }

        timer.start(-1)
        assertTrue(timer.state.value.pauseWhenTrackEnds)
        assertNull(timer.remainingMillis())
        assertTrue(timer.onTrackEnded())
        assertFalse(timer.onTrackEnded())
        assertFalse(timer.state.value.isActive)
        assertEquals(1, pauses)
    }
}
