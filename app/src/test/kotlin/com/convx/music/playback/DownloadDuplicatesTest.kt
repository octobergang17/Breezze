package com.convx.music.playback

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DownloadDuplicatesTest {
    @After
    fun clear() {
        listOf("single", "album", "other").forEach(DownloadDuplicates::unregister)
    }

    @Test
    fun `same recording under another id finds the finished download`() {
        DownloadDuplicates.register("single", "Blinding Lights", "The Weeknd", 200)
        assertEquals("single", DownloadDuplicates.ownerOf("album", " blinding lights ", "the weeknd", 201))
        assertNull(DownloadDuplicates.ownerOf("album", "Blinding Lights (feat. Nobody)", "the weeknd", 201))
    }

    @Test
    fun `a different version or length is not merged`() {
        DownloadDuplicates.register("single", "Blinding Lights", "The Weeknd", 200)
        assertNull(DownloadDuplicates.ownerOf("album", "Blinding Lights (Live)", "The Weeknd", 200))
        assertNull(DownloadDuplicates.ownerOf("album", "Blinding Lights", "The Weeknd", 215))
    }

    @Test
    fun `a removed download no longer owns anything and a song never owns itself`() {
        DownloadDuplicates.register("single", "Song", "Artist", 180)
        assertNull(DownloadDuplicates.ownerOf("single", "Song", "Artist", 180))
        DownloadDuplicates.unregister("single")
        assertNull(DownloadDuplicates.ownerOf("album", "Song", "Artist", 180))
    }

    @Test
    fun `unknown owner duration never matches`() {
        DownloadDuplicates.register("single", "Song", "Artist", 0)
        assertNull(DownloadDuplicates.ownerOf("album", "Song", "Artist", 1))
    }

    @Test
    fun `multiple eligible candidates never select an arbitrary owner`() {
        DownloadDuplicates.register("single", "Song", "Artist", 200)
        DownloadDuplicates.register("album", "Song", "Artist", 201)
        assertNull(DownloadDuplicates.ownerOf("other", "Song", "Artist", 200))
    }

    @Test
    fun `ineligible owners are not reused`() {
        DownloadDuplicates.register("single", "Song", "Artist", 200)
        assertNull(DownloadDuplicates.ownerOf("album", "Song", "Artist", 200) { false })
        assertEquals("single", DownloadDuplicates.ownerOf("album", "Song", "Artist", 200) { it == "single" })
    }

    @Test
    fun `metadata changes remove stale identity and invalid refreshes remove the owner`() {
        DownloadDuplicates.register("single", "Old", "Artist", 200)
        DownloadDuplicates.register("single", "New", "Artist", 200)
        assertNull(DownloadDuplicates.ownerOf("album", "Old", "Artist", 200))
        assertEquals("single", DownloadDuplicates.ownerOf("album", "New", "Artist", 200))
        DownloadDuplicates.register("single", "New", null, 200)
        assertNull(DownloadDuplicates.ownerOf("album", "New", "Artist", 200))
    }

    @Test
    fun `artist punctuation and accents are preserved but canonical Unicode matches`() {
        DownloadDuplicates.register("single", "Song", "AC/DC", 200)
        assertNull(DownloadDuplicates.ownerOf("album", "Song", "AC DC", 200))
        DownloadDuplicates.register("single", "Café", "José", 200)
        assertNull(DownloadDuplicates.ownerOf("album", "Café", "Jose", 200))
        assertEquals("single", DownloadDuplicates.ownerOf("album", "Cafe\u0301", "José", 202))
        assertNull(DownloadDuplicates.ownerOf("album", "Café", "José", 203))
    }

    @Test
    fun `missing artist or duration never matches`() {
        DownloadDuplicates.register("single", "Song", null, 180)
        assertNull(DownloadDuplicates.ownerOf("album", "Song", null, 180))
        DownloadDuplicates.register("other", "Song", "Artist", 180)
        assertNull(DownloadDuplicates.ownerOf("album", "Song", "Artist", -1))
    }
}
