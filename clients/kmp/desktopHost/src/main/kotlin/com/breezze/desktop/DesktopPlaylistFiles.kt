package com.breezze.desktop

import com.convx.music.catalog.presentation.PortablePlaylistFileActions
import com.convx.music.library.BreezzePlaylistCodec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.awt.FileDialog
import java.awt.Frame
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardOpenOption

internal class DesktopPlaylistFiles(private val owner: Frame) : PortablePlaylistFileActions {
    override suspend fun readMetadata(): String? {
        val file = choose(FileDialog.LOAD, "Open JSPF or CSV playlist", null) ?: return null
        return withContext(Dispatchers.IO) { readBoundedPlaylist(file) }
    }

    override suspend fun saveMetadata(payload: String, csv: Boolean): Boolean {
        val file = choose(FileDialog.SAVE, "Save playlist metadata (new file)", if (csv) "playlist.csv" else "playlist.jspf")
            ?: return false
        return withContext(Dispatchers.IO) {
            writeNewPlaylist(file, payload)
            true
        }
    }

    private suspend fun choose(mode: Int, title: String, filename: String?): Path? =
        withContext(Dispatchers.Main) {
            val dialog = FileDialog(owner, title, mode)
            try {
                dialog.file = filename
                dialog.isVisible = true
                dialog.files.firstOrNull()?.toPath()
            } finally {
                dialog.dispose()
            }
        }
}

internal fun readBoundedPlaylist(path: Path): String {
    require(Files.isRegularFile(path)) { "Select a regular playlist file" }
    return Files.newInputStream(path).use { input ->
        val bytes = input.readNBytes(BreezzePlaylistCodec.MAX_BYTES + 1)
        require(bytes.size <= BreezzePlaylistCodec.MAX_BYTES) { "Playlist file exceeds 1 MiB" }
        bytes.decodeToString(throwOnInvalidSequence = true)
    }
}

/** Never truncate a preexisting file. The selected path must be new. */
internal fun writeNewPlaylist(path: Path, payload: String) {
    val bytes = payload.encodeToByteArray()
    require(bytes.isNotEmpty() && bytes.size <= BreezzePlaylistCodec.MAX_BYTES)
    Files.newOutputStream(path, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE).use {
        it.write(bytes)
    }
}
