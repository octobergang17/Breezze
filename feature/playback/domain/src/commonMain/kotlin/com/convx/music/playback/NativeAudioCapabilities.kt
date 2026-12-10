package com.convx.music.playback

/** Conservative native decoder capability policy. Unknown or unsupported remote
 * formats fail closed; runtime decoder failures still require transport recovery.
 */
object NativeAudioCapabilities {
    fun desktop(stream: PlaybackAudioStream): Boolean = when (baseMime(stream)) {
        "audio/mpeg", "audio/mp3", "audio/mp4", "audio/aac", "audio/x-m4a",
        "audio/wav", "audio/x-wav", "audio/aiff", "audio/x-aiff",
        "application/vnd.apple.mpegurl", "application/x-mpegurl" -> !unsupportedDesktopCodec(stream)
        else -> false
    }

    fun ios(stream: PlaybackAudioStream): Boolean = when (baseMime(stream)) {
        "audio/mpeg", "audio/mp3", "audio/mp4", "audio/aac", "audio/x-m4a",
        "audio/wav", "audio/x-wav", "audio/aiff", "audio/x-aiff", "audio/flac",
        "application/vnd.apple.mpegurl", "application/x-mpegurl" -> true
        else -> false
    }

    private fun baseMime(stream: PlaybackAudioStream) = stream.mimeType.substringBefore(';').trim().lowercase()
    private fun unsupportedDesktopCodec(stream: PlaybackAudioStream): Boolean {
        val mime = stream.mimeType.lowercase()
        return listOf("alac", "ec-3", "eac3", "opus", "flac").any { it in mime }
    }
}
