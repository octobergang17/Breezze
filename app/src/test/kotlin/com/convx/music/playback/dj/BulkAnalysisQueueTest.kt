package com.convx.music.playback.dj

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BulkAnalysisQueueTest {
    @Test fun deduplicatesQueuedAndActiveTracks() {
        val queue = BulkAnalysisQueue<String> { it }
        assertEquals(2, queue.offer(listOf("a", "a", "b")))
        assertEquals("a", queue.poll())
        assertEquals(0, queue.offer(listOf("a", "b")))
        queue.finish()
        assertEquals("b", queue.poll())
        queue.finish()
        assertTrue(queue.isEmpty())
    }

    @Test fun acceptsLateSubmissionAfterWorkerObservesEmptyQueue() {
        val queue = BulkAnalysisQueue<String> { it }
        assertNull(queue.poll())
        assertEquals(1, queue.offer(listOf("late")))
        queue.finish()
        assertEquals("late", queue.poll())
    }

    @Test fun preemptedTrackResumesBeforeOtherQueuedTracksWithoutDuplicatingIdentity() {
        val queue = BulkAnalysisQueue<String> { it }
        queue.offer(listOf("a", "b"))
        assertEquals("a", queue.poll())
        queue.retryActive("a")
        assertEquals(0, queue.offer(listOf("a", "b")))
        assertEquals("a", queue.poll())
        queue.finish()
        assertEquals("b", queue.poll())
        queue.finish()
        assertTrue(queue.isEmpty())
    }

    @Test fun cancellationDropsPendingButKeepsActiveIdentityUntilCompletion() {
        val queue = BulkAnalysisQueue<String> { it }
        queue.offer(listOf("a", "b"))
        assertEquals("a", queue.poll())
        queue.clear()
        assertTrue(queue.isEmpty())
        assertEquals(0, queue.offer(listOf("a")))
        queue.finish()
        assertEquals(1, queue.offer(listOf("a")))
    }
}
