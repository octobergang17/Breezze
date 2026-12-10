package com.breezze.desktop

import com.convx.music.playback.PlaybackAudioStream
import com.convx.music.playback.PlaybackRequestTrack
import java.net.URI
import java.nio.file.Files
import java.nio.file.Path
import java.util.UUID

/** Only the native file chooser can register a file. Remote catalog results cannot opt into file access. */
internal class SelectedLocalAudio {
    private val selected = mutableMapOf<String, Path>()

    fun register(path: Path): PlaybackRequestTrack? = registerMedia(path, video = false)

    fun registerVideo(path: Path): PlaybackRequestTrack? = registerMedia(path, video = true)

    private fun registerMedia(path: Path, video: Boolean): PlaybackRequestTrack? {
        val real = runCatching { path.toRealPath() }.getOrNull() ?: return null
        if (!Files.isRegularFile(real) || !Files.isReadable(real)) return null
        val mime = mimeType(real) ?: return null
        if (mime.startsWith("video/") != video) return null
        val id = UUID.randomUUID().toString()
        selected[id] = real
        return PlaybackRequestTrack(PROVIDER_ID, id, real.fileName.toString(), emptyList())
    }

    fun resolve(track: PlaybackRequestTrack): PlaybackAudioStream? {
        if (track.providerId != PROVIDER_ID) return null
        val path = selected[track.id] ?: return null
        if (!Files.isRegularFile(path) || !Files.isReadable(path) ||
            runCatching { path.toRealPath() }.getOrNull() != path) return null
        val mime = mimeType(path) ?: return null
        return PlaybackAudioStream(path.toUri().toASCIIString(), mime, null, 0)
    }

    fun permits(track: PlaybackRequestTrack, uri: URI): Boolean =
        if (track.providerId == PROVIDER_ID) {
            resolve(track)?.url == uri.toASCIIString()
        } else {
            uri.scheme == "https" && !uri.host.isNullOrBlank() && uri.userInfo == null
        }

    fun clear() = selected.clear()

    private fun mimeType(path: Path): String? = when (path.fileName.toString().substringAfterLast('.').lowercase()) {
        "mp3" -> "audio/mpeg"
        "wav" -> "audio/wav"
        "aif", "aiff" -> "audio/aiff"
        "m4a" -> "audio/mp4"
        "mp4", "m4v" -> "video/mp4"
        else -> null
    }

    companion object {
        const val PROVIDER_ID = "breezze_selected_local_audio"
        fun isVideoTitle(title: String): Boolean = title.substringAfterLast('.').lowercase() in setOf("mp4", "m4v")
    }
}
