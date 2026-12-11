package com.convx.music.listentogether

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.URI
import java.net.URLDecoder

class ListeningServerUrlsTest {
    @Test
    fun installedLegacyDefaultsAreNeverSelected() {
        assertNull(ListeningServerUrls.party(null))
        assertNull(ListeningServerUrls.party(" "))
        assertNull(ListeningServerUrls.party("https://API.BITCHORD.KUSHAGRASINGH.IN:443/path/"))
        assertNull(ListeningServerUrls.party("https://bitchord-listen-together.onrender.com/"))
        assertNull(ListeningServerUrls.room("wss://convx-sync.cosmictaser-dev.workers.dev."))
        assertNull(ListeningServerUrls.room("wss://devilmi-vivi-music-listen-together.hf.space"))
        assertNull(ListeningServerUrls.room("wss://vivimusic-listen-together.onrender.com"))
    }

    @Test
    fun selfHostedAndLocalDevelopmentServersKeepTheirBasePaths() {
        assertEquals("https://party.example:7443/breezze", ListeningServerUrls.party(" HTTPS://Party.Example:7443/breezze/ "))
        assertEquals("wss://room.example/sync", ListeningServerUrls.room("wss://room.example/sync/"))
        assertEquals("http://10.0.2.2:8080", ListeningServerUrls.party("http://10.0.2.2:8080"))
        assertEquals("ws://localhost:8080", ListeningServerUrls.room("ws://localhost:8080"))
    }

    @Test
    fun refusalCoversBadProtocolsAndUrlPartsThatMayContainCredentials() {
        assertNull(ListeningServerUrls.party("http://party.example"))
        assertNull(ListeningServerUrls.room("ws://room.example"))
        assertNull(ListeningServerUrls.party("https://user:secret@party.example"))
        assertNull(ListeningServerUrls.party("https://party.example?token=example"))
        assertNull(ListeningServerUrls.party("https://party.example#other"))
        assertNull(ListeningServerUrls.party("https:///malformed"))
        assertNull(ListeningServerUrls.party("https://party.example:65536"))
        assertNull(ListeningServerUrls.room("wss://room.example:0"))
    }

    @Test
    fun invitationLinksUseTheBreezzeSchemeAndRoundTripCustomServer() {
        val server = "https://party.example:7443/breezze"
        val link = URI(ListeningServerUrls.partyInvite("BREEZE", server))
        assertEquals("breezze", link.scheme)
        assertEquals("party", link.host)
        assertEquals("/BREEZE", link.path)
        assertEquals(server, URLDecoder.decode(link.rawQuery.substringAfter("server="), "UTF-8"))
        assertEquals("breezze://listen?code=BREEZE", ListeningServerUrls.roomInvite("BREEZE"))
        assertTrue(ListeningServerUrls.isPartyScheme("convx"))
        assertTrue(ListeningServerUrls.isPartyScheme("BREEZZE"))
        assertFalse(ListeningServerUrls.isPartyScheme("other"))
    }
}
