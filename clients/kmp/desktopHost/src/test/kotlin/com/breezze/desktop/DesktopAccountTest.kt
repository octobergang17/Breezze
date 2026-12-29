package com.breezze.desktop

import com.convx.music.account.MusicAccount
import com.convx.music.account.MusicAccountState
import com.convx.music.account.presentation.MusicAccountPresentationState
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopAccountTest {
    private val listener = MusicAccount("channel-1", "Listener", "user@example.com")

    @Test
    fun accountActionRequiresAnIdleSessionOrFailedRestore() {
        val checking = MusicAccountPresentationState()
        val guest = checking.copy(isRestoring = false)
        val signedIn = guest.copy(account = MusicAccountState.SignedIn(listener))
        assertFalse(checking.canSignOut)
        assertFalse(guest.canSignOut)
        assertNull(guest.desktopAccount)
        assertEquals(listener, signedIn.desktopAccount)
        assertEquals("Sign out", signedIn.desktopActionLabel)
        assertTrue(signedIn.canSignOut)
        assertFalse(signedIn.copy(isWorking = true).canSignOut)
        val failed = guest.copy(message = "Offline")
        assertTrue(failed.canSignOut)
        assertEquals("Forget saved session", failed.desktopActionLabel)
    }

    @Test
    fun queueFileIsStableAcrossRenamesAndDistinctAcrossIdentities() {
        val name = listener.desktopQueueFileName()
        assertEquals(name, listener.copy(name = "Renamed").desktopQueueFileName())
        assertNotEquals(name, listener.copy(dataSyncId = "channel-2").desktopQueueFileName())
        val emailOnly = listener.copy(dataSyncId = "")
        assertNotEquals(name, emailOnly.desktopQueueFileName())
        assertEquals(emailOnly.desktopQueueFileName(), emailOnly.copy(email = "USER@example.com").desktopQueueFileName())
        assertNull(emailOnly.copy(email = null).desktopQueueFileName())
        val unsafe = listener.copy(dataSyncId = "/../nested").desktopQueueFileName()
        assertTrue(requireNotNull(unsafe).matches(Regex("playback-[0-9a-f]{64}\\.db")))
    }
}
