package com.convx.music.utils

import com.convx.music.modules.ModuleHttpException
import com.music.spine.SpineModule
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class ModuleLookupOrderTest {
    private val primary = SpineModule("a", "Primary")
    private val secondary = SpineModule("b", "Secondary")
    private val order = listOf(primary.id, secondary.id)
    private val indexes = listOf(Result.success(listOf(secondary, primary)))

    @Test fun delayedPrimaryDenialBlocksFastSecondary() {
        for (status in listOf(401, 403, 451)) {
            val done = CompletableDeferred<Unit>()
            val failure = assertThrows(ModuleHttpException::class.java) {
                runBlocking {
                    resolveInModuleOrder(order, indexes) {
                        if (it == primary) {
                            done.await()
                            throw ModuleHttpException(status)
                        }
                        done.complete(Unit)
                        "secondary"
                    }
                }
            }
            assertEquals(status, failure.status)
        }
    }

    @Test fun lowerPriorityDenialCannotBlockPrimary() = runBlocking {
        val done = CompletableDeferred<Unit>()
        val selected = resolveInModuleOrder(order, indexes) {
            if (it == secondary) {
                done.complete(Unit)
                throw ModuleHttpException(403)
            }
            done.await()
            "primary"
        }
        assertEquals("primary", selected)
    }

    @Test fun deniedIndexBlocksSubstitutionForMissingPrimary() {
        val denied = Result.failure<List<SpineModule>>(ModuleHttpException(403))
        val partial = listOf(denied, Result.success(listOf(secondary)))
        assertThrows(ModuleHttpException::class.java) {
            runBlocking { resolveInModuleOrder(order, partial) { error("Unexpected lookup") } }
        }
    }

    @Test fun rejectsASecondaryGrantThatExpiredWhileWaitingForThePrimary() = runBlocking {
        val granted = CompletableDeferred<Unit>()
        var valid = true
        val selected = resolveInModuleOrder<String>(order, indexes, isCurrent = { valid }) {
            if (it == primary) {
                granted.await()
                valid = false
                null
            } else {
                granted.complete(Unit)
                "secondary"
            }
        }
        assertEquals(null, selected)
    }

    @Test fun unrelatedSlowIndexDoesNotDelayAnAlreadyDiscoveredPrimary() = runBlocking {
        val slow = CompletableDeferred<Result<List<SpineModule>>>()
        val result = resolveFromModuleIndexes(
            enabledOrder = listOf(primary.id),
            sources = listOf("primary-index", "unrelated-index"),
            fetchIndex = { source ->
                if (source == "primary-index") Result.success(listOf(primary))
                else slow.await()
            },
        ) { module ->
            if (module == primary) "primary" else null
        }
        assertEquals("primary", result)
        assertEquals(false, slow.isCompleted)
    }

    @Test fun fastSecondaryLookupCannotOutrankDelayedPrimaryIndex() = runBlocking {
        val releasePrimary = CompletableDeferred<Unit>()
        val secondaryStarted = CompletableDeferred<Unit>()
        val result = resolveFromModuleIndexes(
            enabledOrder = order,
            sources = listOf("primary-index", "secondary-index"),
            fetchIndex = { source ->
                if (source == "primary-index") {
                    releasePrimary.await()
                    Result.success(listOf(primary))
                } else {
                    Result.success(listOf(secondary))
                }
            },
        ) { module ->
            if (module == secondary) {
                secondaryStarted.complete(Unit)
                "secondary"
            } else {
                "primary"
            }
        }
        assertEquals(true, secondaryStarted.isCompleted)
        assertEquals("primary", result)
    }

    @Test fun deniedIndexStillBlocksSubstitutionForMissingHigherPriorityModule() {
        val failure = assertThrows(ModuleHttpException::class.java) {
            runBlocking {
                resolveFromModuleIndexes(
                    enabledOrder = order,
                    sources = listOf("denied-index", "secondary-index"),
                    fetchIndex = { source ->
                        if (source == "denied-index") Result.failure(ModuleHttpException(403))
                        else Result.success(listOf(secondary))
                    },
                ) { "secondary" }
            }
        }
        assertEquals(403, failure.status)
    }

    @Test fun temporaryFailureAllowsSecondaryAndCancellationDoesNot() {
        val selected = runBlocking {
            resolveInModuleOrder(order, indexes) {
                if (it == primary) throw ModuleHttpException(503)
                "secondary"
            }
        }
        assertEquals("secondary", selected)
        assertThrows(CancellationException::class.java) {
            runBlocking {
                resolveInModuleOrder(order, indexes) {
                    if (it == primary) throw CancellationException()
                    "secondary"
                }
            }
        }
    }
}
