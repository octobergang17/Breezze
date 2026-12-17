package com.convx.music.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CastHandoffPolicyTest {
    @Test
    fun explicitPhoneDisconnectResumesTheExactCastPosition() {
        val decision = decideCastHandoff(
            resumeRequested = true,
            receiverWasPlaying = true,
            positionMs = 123_456L,
        )
        assertEquals(123_456L, decision.positionMs)
        assertTrue(decision.resumeLocalPlayback)
    }

    @Test
    fun unexpectedSessionLossDoesNotStartLocalAudio() {
        val decision = decideCastHandoff(
            resumeRequested = false,
            receiverWasPlaying = true,
            positionMs = 42_000L,
        )
        assertFalse(decision.resumeLocalPlayback)
    }

    @Test
    fun pausedReceiverDoesNotAutoResumeLocalAudio() {
        val decision = decideCastHandoff(
            resumeRequested = true,
            receiverWasPlaying = false,
            positionMs = 42_000L,
        )
        assertFalse(decision.resumeLocalPlayback)
    }

    @Test
    fun negativeCastClockIsClampedToZero() {
        val decision = decideCastHandoff(
            resumeRequested = true,
            receiverWasPlaying = true,
            positionMs = -10L,
        )
        assertEquals(0L, decision.positionMs)
    }
}
