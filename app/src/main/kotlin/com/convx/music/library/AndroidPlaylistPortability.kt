package com.convx.music.library

import android.content.Context
import android.net.Uri
import com.convx.music.db.MusicDatabase
import com.convx.music.db.entities.PlaylistEntity
import com.convx.music.db.entities.PlaylistSongMap
import java.io.ByteArrayOutputStream
import java.time.LocalDateTime
import java.util.UUID

/** User-selected metadata files only. Never requests streams or overwrites catalog rows. */
object AndroidPlaylistPortability {
    suspend fun importFile(context: Context, database: MusicDatabase, uri: Uri): PortablePlaylistImportResult {
        val raw = requireNotNull(context.contentResolver.openInputStream(uri)).use { input ->
            val output = ByteArrayOutputStream()
            val buffer = ByteArray(8192)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                require(output.size() + count <= BreezzePlaylistCodec.MAX_BYTES)
                output.write(buffer, 0, count)
            }
            output.toByteArray().decodeToString(throwOnInvalidSequence = true)
        }
        val parsed = BreezzePlaylistCodec.parseMetadata(raw)
        val ids = parsed.tracks.map { it.id }
        var result: PortablePlaylistImportResult? = null
        database.withTransaction {
            val found = ids.chunked(500).flatMap { getSongsByIds(it) }.map { it.id }.toSet()
            val missing = ids.filterNot { it in found }
            if (missing.isNotEmpty()) {
                result = PortablePlaylistImportResult.Unmatched(missing)
            } else {
                val id = "LP" + UUID.randomUUID().toString()
                insertPortablePlaylist(PlaylistEntity(id = id, name = parsed.name, isLocal = true, bookmarkedAt = LocalDateTime.now()))
                ids.forEachIndexed { index, songId ->
                    insert(PlaylistSongMap(playlistId = id, songId = songId, position = index))
                }
                result = PortablePlaylistImportResult.Imported(id, ids.size)
            }
        }
        return checkNotNull(result)
    }

    fun writeFile(context: Context, uri: Uri, payload: String) {
        requireNotNull(context.contentResolver.openOutputStream(uri, "wt")).use {
            it.write(payload.encodeToByteArray())
        }
    }
}
