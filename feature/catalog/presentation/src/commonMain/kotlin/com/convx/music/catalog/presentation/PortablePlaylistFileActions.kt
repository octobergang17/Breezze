package com.convx.music.catalog.presentation

/** Optional platform file picker. Null/false indicates the user cancelled. */
interface PortablePlaylistFileActions {
    suspend fun readMetadata(): String?
    suspend fun saveMetadata(payload: String, csv: Boolean): Boolean
}
