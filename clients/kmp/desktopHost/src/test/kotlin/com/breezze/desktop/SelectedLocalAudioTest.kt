package com.breezze.desktop

import java.net.URI
import java.nio.file.Files
import kotlin.test.*

class SelectedLocalAudioTest {
    @Test fun onlyExplicitlySelectedAudioCanResolveLocally() {
        val file = Files.createTempFile("breezze-local-", ".wav")
        try {
            val sources = SelectedLocalAudio()
            val track = assertNotNull(sources.register(file))
            val stream = assertNotNull(sources.resolve(track))
            assertEquals("audio/wav", stream.mimeType)
            assertTrue(sources.permits(track, URI(stream.url)))
            assertFalse(sources.permits(track.copy(providerId = "remote"), URI(stream.url)))
            assertNull(sources.resolve(track.copy(id = "unregistered")))
            assertFalse(sources.permits(track, URI("https://example.test/audio.wav")))
            assertTrue(sources.permits(track.copy(providerId = "remote"), URI("https://example.test/audio.wav")))
            assertFalse(sources.permits(track.copy(providerId = "remote"), URI("https://user@example.test/audio.wav")))
            sources.clear()
            assertNull(sources.resolve(track))
        } finally { Files.deleteIfExists(file) }
    }

    @Test fun videoRequiresExplicitVideoSelectionAndCannotBeResolvedByRemoteTrack() {
        val file = Files.createTempFile("breezze-local-", ".mp4")
        try {
            val sources = SelectedLocalAudio()
            assertNull(sources.register(file))
            val track = assertNotNull(sources.registerVideo(file))
            val stream = assertNotNull(sources.resolve(track))
            assertEquals("video/mp4", stream.mimeType)
            assertTrue(sources.permits(track, URI(stream.url)))
            assertFalse(sources.permits(track.copy(providerId = "remote"), URI(stream.url)))
            assertTrue(SelectedLocalAudio.isVideoTitle(track.title))
        } finally { Files.deleteIfExists(file) }
    }

    @Test fun rejectsMissingAndUnsupportedFiles() {
        val file = Files.createTempFile("breezze-local-", ".txt")
        try {
            val sources = SelectedLocalAudio()
            assertNull(sources.register(file))
            assertNull(sources.register(file.resolveSibling("nonexistent-audio.wav")))
        } finally { Files.deleteIfExists(file) }
    }
}
