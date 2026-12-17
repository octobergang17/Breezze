package com.music.spine

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

class SharedModuleCallsTest {
    @Test fun expiringResponsesAreFetchedAgainWhileNonExpiringResponsesAreReused() = runBlocking {
        val calls = SharedModuleCalls<ModuleStreamResponse>(30_000L) { it.expiresAt == null }
        val firstGrant = ModuleStreamResponse(streamUrl = "https://cdn.example/first", expiresAt = 4_102_444_800L)
        val renewedGrant = firstGrant.copy(streamUrl = "https://cdn.example/renewed")
        val unsigned = ModuleStreamResponse(streamUrl = "https://cdn.example/permanent")

        assertEquals(firstGrant, calls.get("signed") { Result.success(firstGrant) }.getOrThrow())
        assertEquals(renewedGrant, calls.get("signed") { Result.success(renewedGrant) }.getOrThrow())
        assertEquals(unsigned, calls.get("unsigned") { Result.success(unsigned) }.getOrThrow())
        assertEquals(unsigned, calls.get("unsigned") { error("Unexpected second lookup") }.getOrThrow())
    }
}
