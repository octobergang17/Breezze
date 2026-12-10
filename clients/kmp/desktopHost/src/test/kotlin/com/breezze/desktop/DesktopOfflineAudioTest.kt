package com.breezze.desktop

import java.nio.file.Files
import java.net.URI
import kotlin.test.*

class DesktopOfflineAudioTest {
    @Test fun importedCopySurvivesReopenAndOriginalRemoval() {
        val folder = Files.createTempDirectory("breezze-offline")
        val original = folder.resolve("test.wav")
        val root = folder.resolve("library")
        try {
            Files.write(original, byteArrayOf(1, 2, 3))
            val saved = DesktopOfflineAudio(root).importFile(original)
            Files.delete(original)
            val reopened = DesktopOfflineAudio(root)
            assertEquals(listOf(saved), reopened.list())
            val stream = assertNotNull(reopened.resolve(saved))
            assertContentEquals(byteArrayOf(1, 2, 3), Files.readAllBytes(java.nio.file.Path.of(URI(stream.url))))
            assertFalse(reopened.permits(saved.copy(providerId = "remote"), URI(stream.url)))
            assertNull(reopened.resolve(saved.copy(id = "../test.wav")))
            assertTrue(reopened.remove(saved.id))
            assertNull(reopened.resolve(saved))
        } finally { folder.toFile().deleteRecursively() }
    }
    @Test fun removingOfflineCopyNeverDeletesOriginal() {
        val folder = Files.createTempDirectory("breezze-offline")
        try {
            val original = folder.resolve("song.mp3")
            Files.write(original, byteArrayOf(1))
            val library = DesktopOfflineAudio(folder.resolve("library"))
            val saved = library.importFile(original)
            assertTrue(library.remove(saved.id))
            assertTrue(Files.exists(original))
            assertFails { library.importFile(folder.resolve("missing.wav")) }
        } finally { folder.toFile().deleteRecursively() }
    }
}
