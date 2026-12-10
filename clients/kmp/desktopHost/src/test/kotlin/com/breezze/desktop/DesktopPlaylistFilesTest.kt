package com.breezze.desktop

import com.convx.music.library.BreezzePlaylistCodec
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFails

class DesktopPlaylistFilesTest {
    @Test fun metadataFileRoundTripNeverOverwritesExistingFiles() {
        val dir = Files.createTempDirectory("breezze-portability")
        val path = dir.resolve("playlist.jspf")
        try {
            val json = """{"playlist":{"title":"Breezze","track":[]}}"""
            writeNewPlaylist(path, json)
            assertEquals(json, readBoundedPlaylist(path))
            assertFails { writeNewPlaylist(path, "overwrite") }
            assertEquals(json, readBoundedPlaylist(path))
        } finally {
            Files.deleteIfExists(path)
            Files.deleteIfExists(dir)
        }
    }

    @Test fun rejectsOversizedAndInvalidUtf8Files() {
        val path = Files.createTempFile("breezze-portability", ".jspf")
        try {
            Files.write(path, ByteArray(BreezzePlaylistCodec.MAX_BYTES + 1))
            assertFails { readBoundedPlaylist(path) }
            Files.write(path, byteArrayOf(0xc3.toByte(), 0x28))
            assertFails { readBoundedPlaylist(path) }
        } finally {
            Files.deleteIfExists(path)
        }
    }
}
