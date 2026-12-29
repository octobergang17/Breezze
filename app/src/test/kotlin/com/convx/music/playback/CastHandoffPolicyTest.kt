package com.convx.music.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CastHandoffPolicyTest {
    // Equal by value. The framework's individual session instances still differ.
    private data class Session(val device: String = "living room")

    private val first = Session()
    private val second = Session()
    private val policy = CastHandoffPolicy<Session>().apply { attach(first) }

    @Test
    fun explicitPhoneDisconnectResumesTheExactCastPositionOnlyOnce() {
        assertTrue(policy.requestDisconnect(first, true))
        policy.capture(first, "song", 123_456L, playing = true)
        policy.capture(first, "song", 0L, playing = false)
        assertEquals(CastHandoffDecision(123_456L, true), policy.finish(first, "song", true))
        assertNull(policy.finish(first, "song", true))
    }

    @Test
    fun ordinaryDisconnectAndUnexpectedLossStayPaused() {
        policy.capture(first, "song", 42_000L, playing = true)
        assertFalse(policy.requestDisconnect(first, true))
        assertEquals(CastHandoffDecision(42_000L, false), policy.finish(first, "song", true))
        policy.attach(second)
        policy.requestDisconnect(second, false)
        policy.capture(second, "song", 77L, playing = true)
        assertEquals(CastHandoffDecision(77L, false), policy.finish(second, "song", true))
    }

    @Test
    fun pausedReceiverDoesNotAutoResumeLocalAudio() {
        policy.requestDisconnect(first, true)
        policy.capture(first, "song", 42_000L, playing = false)
        assertEquals(CastHandoffDecision(42_000L, false), policy.finish(first, "song", true))
    }

    @Test
    fun noSessionOrUnknownSessionCannotArmHandoff() {
        assertFalse(policy.requestDisconnect(null, true))
        assertFalse(policy.requestDisconnect(second, true))
        policy.capture(first, "song", 4L, playing = true)
        assertEquals(CastHandoffDecision(4L, false), policy.finish(first, "song", true))
    }

    @Test
    fun attachingReplacementRejectsStaleCallbacksAndOldIntent() {
        policy.requestDisconnect(first, true)
        policy.capture(first, "song", 5L, playing = true)
        policy.attach(second)
        policy.capture(first, "song", 6L, playing = true)
        assertNull(policy.finish(first, "song", true))
        policy.capture(second, "song", 7L, playing = true)
        assertEquals(CastHandoffDecision(7L, false), policy.finish(second, "song", true))
    }

    @Test
    fun endWithoutSnapshotCannotSeekOrResume() {
        policy.requestDisconnect(first, true)
        assertEquals(CastHandoffDecision(null, false), policy.finish(first, "song", true))
    }

    @Test
    fun invalidClockOrUnknownRecordingCannotSeekOrResume() {
        policy.requestDisconnect(first, true)
        policy.capture(first, "song", -10L, playing = true)
        assertEquals(CastHandoffDecision(null, false), policy.finish(first, "song", true))
        policy.attach(first)
        policy.requestDisconnect(first, true)
        policy.capture(first, null, 0L, playing = true)
        assertEquals(CastHandoffDecision(null, false), policy.finish(first, null, true))
    }

    @Test
    fun aDifferentLocalSongCannotInheritReceiverPosition() {
        policy.requestDisconnect(first, true)
        policy.capture(first, "previous", 47L, playing = true)
        assertEquals(CastHandoffDecision(null, false), policy.finish(first, "next", true))
    }

    @Test
    fun failedSessionCannotResumeOrLeakIntentAfterReattachment() {
        policy.requestDisconnect(first, true)
        policy.capture(first, "song", 7L, playing = true)
        assertEquals(CastHandoffDecision(7L, false), policy.finish(first, "song", false))
        policy.attach(first)
        policy.requestDisconnect(first, true)
        policy.clear()
        assertNull(policy.finish(first, "song", true))
        policy.attach(first)
        policy.capture(first, "song", 0L, playing = true)
        assertEquals(CastHandoffDecision(0L, false), policy.finish(first, "song", true))
    }

    @Test
    fun oldReceiverAutoAdvanceCannotSupersedePendingPhoneSelection() {
        val guard = CastSelectionGuard()
        guard.begin("selected")

        assertFalse(guard.accepts("old-auto-advance"))
        assertTrue(guard.accepts("selected"))
        assertTrue(guard.accepts("next-after-selection"))
    }

    @Test
    fun newerPhoneSelectionSupersedesAnOlderPendingSelection() {
        val guard = CastSelectionGuard()
        guard.begin("first")
        guard.begin("second")

        assertFalse(guard.accepts("first"))
        assertTrue(guard.accepts("second"))
    }

    @Test
    fun rejectedReceiverQueueLoadReleasesOnlyItsPendingSelection() {
        val guard = CastSelectionGuard()
        guard.begin("rejected")
        assertTrue(guard.cancel("rejected"))

        // The receiver's still-active queue can now synchronize the local player.
        assertTrue(guard.accepts("previous-queue-item"))
    }

    @Test
    fun staleQueueLoadRejectionCannotReleaseANewerSelection() {
        val guard = CastSelectionGuard()
        guard.begin("first")
        guard.begin("second")
        assertFalse(guard.cancel("first"))

        assertFalse(guard.accepts("old-queue-item"))
        assertTrue(guard.accepts("second"))
    }

    @Test
    fun staleCancellationCannotClearANewerSelection() {
        val guard = CastSelectionGuard()
        guard.begin("first")
        guard.begin("second")
        guard.cancel("first")

        assertFalse(guard.accepts("first"))
        assertTrue(guard.accepts("second"))
    }

    @Test
    fun resumedSessionUsesTheReceiversCurrentRecordingForHandoff() {
        val cursor = CastQueueCursor()
        assertFalse(cursor.changed(1, "old"))
        cursor.reset(resumed = true)
        assertTrue(cursor.changed(2, "new"))
        assertFalse(cursor.changed(2, "new"))
        policy.requestDisconnect(first, true)
        policy.capture(first, "new", 1234L, playing = true)
        assertEquals(CastHandoffDecision(1234L, true), policy.finish(first, "new", true))
    }

    @Test
    fun incompleteStatusDoesNotConsumeTheFirstResumedItem() {
        val cursor = CastQueueCursor()
        cursor.reset(resumed = true)
        assertFalse(cursor.changed(0, "old"))
        assertFalse(cursor.changed(4, null))
        assertFalse(cursor.changed(4, " "))
        assertTrue(cursor.changed(4, "new"))
    }

    @Test
    fun newLocalSelectionSupersedesPendingResume() {
        val cursor = CastQueueCursor()
        cursor.reset(resumed = true)
        cursor.reset()
        assertFalse(cursor.changed(5, "previous"))
        assertTrue(cursor.changed(6, "next"))
        assertFalse(cursor.changed(6, "next"))
    }
}
