package com.breezze.desktop

import java.nio.file.Files
import java.net.URI
import kotlin.test.*

class DesktopOfflineAudioTest {
    @Test fun libraryCanGrowBeyondPreviousTrackLimit() {
        val folder = Files.createTempDirectory("breezze-offline-growth")
        try {
            val original = folder.resolve("song.wav")
            Files.write(original, byteArrayOf(1))
            val library = DesktopOfflineAudio(folder.resolve("library"))
            repeat(201) { index ->
                Files.write(original, byteArrayOf(index.toByte(), (index shr 8).toByte()))
                library.importFile(original)
            }
            assertEquals(201, library.list().size)
        } finally { folder.toFile().deleteRecursively() }
    }

    @Test fun insufficientDeviceSpaceDoesNotCreatePartialTracks() {
        val folder = Files.createTempDirectory("breezze-offline-space")
        try {
            val original = folder.resolve("song.wav")
            Files.write(original, byteArrayOf(1, 2, 3))
            var freeBytes = 2L
            val library = DesktopOfflineAudio(folder.resolve("library")) { freeBytes }
            assertFails { library.importFile(original) }
            assertTrue(library.list().isEmpty())
            freeBytes = 3L
            library.importFile(original)
            assertEquals(1, library.list().size)
            freeBytes = 0L
            Files.write(original, byteArrayOf(4, 5, 6))
            assertFails { library.importFile(original) }
            assertEquals(1, library.list().size)
        } finally { folder.toFile().deleteRecursively() }
    }

    @Test fun identicalImportReusesExistingCopyEvenWithoutFreeSpace() {
        val folder = Files.createTempDirectory("breezze-offline-dedup")
        try {
            val original = folder.resolve("song.wav")
            val another = Files.createDirectories(folder.resolve("other")).resolve("song.wav")
            Files.write(original, byteArrayOf(1, 2, 3))
            Files.write(another, byteArrayOf(1, 2, 3))
            var freeBytes = 3L
            val root = folder.resolve("library")
            val saved = DesktopOfflineAudio(root) { freeBytes }.importFile(original)
            freeBytes = 0L
            val reopened = DesktopOfflineAudio(root) { freeBytes }
            assertEquals(saved, reopened.importFile(original))
            assertEquals(saved, reopened.importFile(another))
            assertEquals(listOf(saved), reopened.list())
            Files.list(root).use { assertEquals(1L, it.count()) }
        } finally { folder.toFile().deleteRecursively() }
    }

    @Test fun sameNameAndSizeButDifferentContentIsNotDeduplicated() {
        val folder = Files.createTempDirectory("breezze-offline-distinct")
        try {
            val original = folder.resolve("song.wav")
            val library = DesktopOfflineAudio(folder.resolve("library"))
            Files.write(original, byteArrayOf(1, 2, 3))
            val first = library.importFile(original)
            Files.write(original, byteArrayOf(1, 2, 4))
            val second = library.importFile(original)
            assertNotEquals(first.id, second.id)
            assertEquals(setOf(first, second), library.list().toSet())
            assertContentEquals(byteArrayOf(1, 2, 3), Files.readAllBytes(java.nio.file.Path.of(URI(assertNotNull(library.resolve(first)).url))))
            assertContentEquals(byteArrayOf(1, 2, 4), Files.readAllBytes(java.nio.file.Path.of(URI(assertNotNull(library.resolve(second)).url))))
        } finally { folder.toFile().deleteRecursively() }
    }

    @Test fun changedSourceNeverPublishesPartialCopy() {
        val folder = Files.createTempDirectory("breezze-offline-changing-source")
        try {
            val original = folder.resolve("song.wav")
            Files.write(original, byteArrayOf(1, 2, 3))
            val root = folder.resolve("library")
            val library = DesktopOfflineAudio(root) {
                Files.write(original, byteArrayOf(1))
                100L
            }
            assertFailsWith<IllegalArgumentException> { library.importFile(original) }
            assertTrue(library.list().isEmpty())
            Files.list(root).use { assertEquals(0L, it.count()) }
        } finally { folder.toFile().deleteRecursively() }
    }

    @Test fun sameLengthRewriteWithRestoredTimestampCannotPublishAnOfflineCopy() {
        val folder = Files.createTempDirectory("breezze-offline-rewrite")
        try {
            val original = folder.resolve("song.wav")
            Files.write(original, byteArrayOf(1, 2, 3))
            val timestamp = Files.getLastModifiedTime(original)
            val root = folder.resolve("library")
            val library = DesktopOfflineAudio(root) {
                Files.write(original, byteArrayOf(4, 5, 6))
                Files.setLastModifiedTime(original, timestamp)
                100L
            }
            assertFailsWith<IllegalArgumentException> { library.importFile(original) }
            assertTrue(library.list().isEmpty())
            Files.list(root).use { assertEquals(0L, it.count()) }
            assertContentEquals(byteArrayOf(4, 5, 6), Files.readAllBytes(original))
        } finally { folder.toFile().deleteRecursively() }
    }

    @Test fun contentVerificationHandlesMultipleBuffersAndReusesIdenticalCopy() {
        val folder = Files.createTempDirectory("breezze-offline-multi-buffer")
        try {
            val original = folder.resolve("song.wav")
            val bytes = ByteArray(200_003) { (it % 251).toByte() }
            Files.write(original, bytes)
            val library = DesktopOfflineAudio(folder.resolve("library"))
            val track = library.importFile(original)
            assertContentEquals(bytes, Files.readAllBytes(java.nio.file.Path.of(URI(assertNotNull(library.resolve(track)).url))))
            assertEquals(track, library.importFile(original))
            assertEquals(listOf(track), library.list())
        } finally { folder.toFile().deleteRecursively() }
    }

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
