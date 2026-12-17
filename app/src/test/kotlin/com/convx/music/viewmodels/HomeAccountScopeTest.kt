package com.convx.music.viewmodels

import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Test

class HomeAccountScopeTest {
    @Test
    fun switchingChannelsWithTheSameCookieClearsTheShelfAndRejectsItsDelayedResults() {
        val scope = HomeAccountScope()
        var shelf: String? = null
        val previous = scope.select("fixture-cookie", "first-channel") { shelf = null }
        scope.publish(previous) { shelf = "first-playlist" }
        assertEquals("first-playlist", shelf)

        val current = scope.select("fixture-cookie", "second-channel") { shelf = null }
        scope.publish(previous) { shelf = "delayed-first-playlist" }
        assertEquals(null, shelf)

        scope.publish(current) { shelf = "second-playlist" }
        assertEquals("second-playlist", shelf)
    }

    @Test
    fun signingOutAndReturningToTheSameChannelInvalidatesItsOriginalRequests() {
        val scope = HomeAccountScope()
        val firstSignIn = scope.select("fixture-cookie", "channel") {}
        var name = "Listener"

        scope.select(null, null) { name = "Guest" }
        scope.publish(firstSignIn) { name = "Previous result" }
        assertEquals("Guest", name)

        val secondSignIn = scope.select("fixture-cookie", "channel") { name = "Guest" }
        scope.publish(firstSignIn) { name = "Previous result" }
        assertEquals("Guest", name)
        scope.publish(secondSignIn) { name = "Current result" }
        assertEquals("Current result", name)
    }

    @Test
    fun refreshingTheSameListenerKeepsCurrentResults() {
        val scope = HomeAccountScope()
        var clears = 0
        val listener = scope.select("fixture-cookie", "channel") { clears++ }

        assertSame(listener, scope.select("fixture-cookie", "channel") { clears++ })
        assertEquals(1, clears)
    }
}
