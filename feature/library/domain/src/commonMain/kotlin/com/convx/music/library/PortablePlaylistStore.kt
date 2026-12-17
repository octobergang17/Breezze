package com.convx.music.library

/** Explicitly reports missing catalog identities without creating partial playlists. */
sealed interface PortablePlaylistImportResult {
    data class Imported(val playlistId: String, val trackCount: Int) : PortablePlaylistImportResult
    data class Unmatched(val recordingIds: List<String>) : PortablePlaylistImportResult
}

/** Operates only on the library database supplied by the current client.
 * Imported file metadata is never allowed to overwrite existing catalog metadata.
 */
interface PortablePlaylistStore {
    suspend fun importMetadata(raw: String): PortablePlaylistImportResult
    suspend fun exportPlaylist(playlistId: String, csv: Boolean): String
}
