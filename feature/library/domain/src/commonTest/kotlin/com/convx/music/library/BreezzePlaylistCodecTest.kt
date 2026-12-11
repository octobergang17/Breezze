package com.convx.music.library

import kotlin.test.*

class BreezzePlaylistCodecTest {
    private val track = PortableRecording("commons:123", "A, \"song\"", "Artist")

    @Test fun roundTripPreservesOrderAndRejectsUrls() {
        val next = track.copy(id = "archive:open-recording")
        val playlist = PortablePlaylist("Mix", listOf(track, next, track, track.copy(id = "https://example.org/private")))
        val encoded = BreezzePlaylistCodec.exportJspf(playlist)
        assertEquals(PortablePlaylist("Mix", listOf(track, next)), BreezzePlaylistCodec.parseJspf(encoded))
        assertFalse(encoded.contains("example.org"))
    }

    @Test fun acceptsLegacyIdentifiersButNotPathsOrAmbiguousRows() {
        val raw = """{"playlist":{"title":"Mix","track":[
            {"identifier":["urn:breezze:track:commons:123"],"title":"A","creator":"B","location":["https://example.org/private"]},
            {"identifier":["urn:breezze:track:commons:123"],"title":"Duplicate","creator":"B"},
            {"identifier":["urn:breezze:track:commons:456","urn:breezze:track:commons:789"],"title":"Ambiguous","creator":"B"},
            {"location":["https://example.org/private"],"title":"URL","creator":"B"}
        ]}}"""
        assertEquals(listOf(PortableRecording("commons:123", "A", "B")), BreezzePlaylistCodec.parseJspf(raw).tracks)
        for (id in listOf("archive:../bad", "archive:x..y", "commons:0", "addon:bad:../x", "file:/tmp/x")) {
            assertFalse(BreezzePlaylistCodec.validId(id))
        }
        assertTrue(BreezzePlaylistCodec.validId("addon:demo:abc-123"))
        assertTrue(BreezzePlaylistCodec.validId("abcdefghijk"))
    }

    @Test fun enforcesInputLimitsAndRejectsEmptyPlaylists() {
        assertFails { BreezzePlaylistCodec.parseJspf(" ".repeat(BreezzePlaylistCodec.MAX_BYTES + 1)) }
        assertFails { BreezzePlaylistCodec.parseJspf("[".repeat(33) + "]".repeat(33)) }
        assertFails { BreezzePlaylistCodec.parseJspf("""{"playlist":{"track":[]}}""") }
        val rows = List(1001) { "{}" }.joinToString(",")
        assertFails { BreezzePlaylistCodec.parseJspf("""{"playlist":{"track":[$rows]}}""") }
    }

    @Test fun rejectsOversizedOrEmptyExportsInsteadOfSilentlyLosingTracks() {
        val oversized = List(BreezzePlaylistCodec.MAX_TRACKS + 1) { index ->
            track.copy(id = "commons:${index + 1}")
        }
        assertFailsWith<IllegalArgumentException> {
            BreezzePlaylistCodec.exportJspf(PortablePlaylist("Oversized", oversized))
        }
        assertFailsWith<IllegalArgumentException> { BreezzePlaylistCodec.exportCsv(oversized) }
        val unsupported = listOf(track.copy(id = "file:/private/song"))
        assertFailsWith<IllegalArgumentException> {
            BreezzePlaylistCodec.exportJspf(PortablePlaylist("Unsupported", unsupported))
        }
        assertFailsWith<IllegalArgumentException> { BreezzePlaylistCodec.exportCsv(emptyList()) }
        val atLimit = oversized.dropLast(1)
        assertEquals(atLimit, BreezzePlaylistCodec.parseJspf(
            BreezzePlaylistCodec.exportJspf(PortablePlaylist("At limit", atLimit))
        ).tracks)
    }

    @Test fun protectsSpreadsheetCells() {
        assertEquals(
            "recording_id,title,artist\r\n\"commons:123\",\"'=SUM(1,2)\",\"a\"\"b\"\r\n",
            BreezzePlaylistCodec.exportCsv(listOf(track.copy(title = "=SUM(1,2)", artist = "a\"b")))
        )
    }

    @Test fun importsCsvWithQuotedCellsLineBreaksAndSpreadsheetSafeIds() {
        val second = PortableRecording("-abcdefghij", "Two\nlines", "藝人")
        val csv = BreezzePlaylistCodec.exportCsv(listOf(track, second))
        assertEquals(listOf(track, second), BreezzePlaylistCodec.parseMetadata("\uFEFF$csv").tracks)
        val duplicate = "\"commons:123\",\"Different title\",\"Different artist\""
        assertEquals(listOf(track, second), BreezzePlaylistCodec.parseMetadata(csv + duplicate).tracks)
        assertEquals(track, BreezzePlaylistCodec.parseMetadata(
            "recording_id,title,artist\ncommons:123,\"A, \"\"song\"\"\",Artist"
        ).tracks.single())
    }

    @Test fun rejectsMalformedCsvAndNonRecordingReferences() {
        val header = "recording_id,title,artist\n"
        for (row in listOf(
            "https://example.org/private,Title,Artist",
            "abcdefghij,Title,Artist",
            "commons:123,\"Unterminated,Artist",
            "commons:123,\"Title\" trailing,Artist",
            "commons:123,Title,Artist,extra",
            "commons:123,Title,Artist\r",
            "commons:123,Title,",
        )) {
            assertFails { BreezzePlaylistCodec.parseMetadata(header + row) }
        }
        assertFails { BreezzePlaylistCodec.parseMetadata(header + "commons:123,Title,Artist\n".repeat(1001)) }
    }
}
