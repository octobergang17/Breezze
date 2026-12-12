package com.breezze.desktop

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.fail

class DesktopStartupTest {
    @Test fun readyStorageHandsOffWithoutShowingRecovery() = runBlocking {
        val ready = CompletableDeferred("open")

        assertEquals("open", awaitDesktopStorage(ready) { fail("Storage is ready") })
    }

    @Test fun delayedStorageShowsRecoveryAndCanFinishTheSameAttempt() = runBlocking {
        val opening = CompletableDeferred<String>()
        val slow = CompletableDeferred<Unit>()
        val startup = async {
            awaitDesktopStorage(opening, timeoutMillis = 0) { slow.complete(Unit) }
        }

        slow.await()
        assertFalse(startup.isCompleted)
        assertFalse(opening.isCancelled)
        opening.complete("open")
        assertEquals("open", startup.await())
    }

    @Test fun failedStorageStillReportsItsErrorAfterShowingRecovery() {
        runBlocking {
            val opening = CompletableDeferred<String>()
            val failure = IOException("Failed to open local storage")
            val reported = assertFailsWith<IOException> {
                awaitDesktopStorage(opening, timeoutMillis = 0) {
                    opening.completeExceptionally(failure)
                }
            }

            assertEquals(failure.message, reported.message)
        }
    }
}
