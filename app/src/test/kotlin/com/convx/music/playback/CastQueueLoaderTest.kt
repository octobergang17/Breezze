package com.convx.music.playback

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CastQueueLoaderTest {
    private val loader = CastQueueLoader()
    private val results = mutableListOf<String>()

    @Test
    fun slowRecordingCannotReplaceANewerSelection() = runBlocking {
        val release = CompletableDeferred<Unit>()
        loader.replace(this, {
            withContext(NonCancellable) { release.await() }
            "first"
        }, { throw it }, results::add)
        yield()
        loader.replace(this, { "second" }, { throw it }, results::add)
        yield()
        release.complete(Unit)
        yield()
        assertEquals(listOf("second"), results)
    }

    @Test
    fun jumpWithinReceiverQueueCancelsOutstandingResolution() = runBlocking {
        var cancelled = false
        loader.replace<String>(this, {
            try {
                awaitCancellation()
            } finally {
                cancelled = true
            }
        }, { throw it }, results::add)
        yield()
        loader.cancel()
        yield()
        assertTrue(cancelled)
        assertTrue(results.isEmpty())
    }

    @Test
    fun staleFailureCannotClearNewerPlaybackState() = runBlocking {
        val release = CompletableDeferred<Unit>()
        loader.replace<String>(this, {
            withContext(NonCancellable) { release.await() }
            error("stale grant")
        }, { results.add("failure") }, results::add)
        yield()
        loader.replace(this, { "current" }, { throw it }, results::add)
        release.complete(Unit)
        yield()
        assertEquals(listOf("current"), results)
    }

    @Test
    fun currentFailureIsReportedAndNextRequestCanRecover() = runBlocking {
        loader.replace<String>(this, { error("unavailable") }, { results.add(it.message!!) }, results::add)
        yield()
        loader.replace(this, { "recovered" }, { throw it }, results::add)
        yield()
        assertEquals(listOf("unavailable", "recovered"), results)
    }
}
