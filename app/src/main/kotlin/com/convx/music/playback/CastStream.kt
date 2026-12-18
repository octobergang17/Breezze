package com.convx.music.playback

import java.net.URI

/** BitChord CastStream adapted to the format and manifest flags from the Android resolver. */
internal class CastStream private constructor(val url: String, val mimeType: String) {
    companion object {
        private val audioType = Regex("audio/[a-z0-9][a-z0-9!#$&^_.+-]*")

        fun fromPlayback(url: String, mimeType: String, isDash: Boolean, isHls: Boolean): CastStream? {
            val uri = runCatching { URI(url) }.getOrNull() ?: return null
            if (uri.scheme !in setOf("https", "http") || uri.host.isNullOrBlank() || uri.rawUserInfo != null) return null
            val type = mimeType.substringBefore(';').trim().lowercase()
            val contentType = when {
                isDash && isHls -> return null
                isDash || type == "application/dash+xml" -> "application/dash+xml"
                isHls || type == "application/x-mpegurl" || type == "application/vnd.apple.mpegurl" -> "application/x-mpegurl"
                audioType.matches(type) -> type
                else -> return null
            }
            // Preserve the resolver's complete URL, including signed query parameters.
            return CastStream(url, contentType)
        }
    }
}
