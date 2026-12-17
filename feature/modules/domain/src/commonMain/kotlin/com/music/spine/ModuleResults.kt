package com.music.spine

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlin.time.Clock

@Serializable
data class ModuleSearchResult(
    @SerialName("id") val id: String = "",
    @SerialName("title") val title: String = "",
    @SerialName("artist") val artist: String = "",
    @SerialName("artistId") val artistId: String? = null,
    @SerialName("album") val album: String = "",
    @SerialName("albumId") val albumId: String? = null,
    @SerialName("albumCover") val albumCover: String? = null,
    @SerialName("duration") val duration: Int = 0,
    @SerialName("trackNumber") val trackNumber: Int = 0,
    @SerialName("audioQuality") val audioQuality: String = "",
    @SerialName("format") val format: String = "",
    @SerialName("availableQualities") val availableQualities: List<String> = emptyList(),
    @SerialName("streamUrl") val streamUrl: String? = null,
)

@Serializable
data class ModuleSearchResponse(
    @SerialName("tracks") val tracks: List<ModuleSearchResult> = emptyList(),
    @SerialName("total") val total: Int = 0,
)

@Serializable
data class ModuleStreamResponse(
    @SerialName("streamUrl") val streamUrl: String? = null,
    @SerialName("track") val track: ModuleStreamTrack? = null,
    @SerialName("mimeType") val mimeType: String? = null,
    @SerialName("streamType") val streamType: String? = null,
    @SerialName("expiresAt") val expiresAt: Long? = null, // Unix epoch seconds
)

fun ModuleStreamResponse.requirePlayable(expectedTrackId: String): ModuleStreamResponse {
    require(streamUrl != null && EclipseAddon.isAllowedUrl(streamUrl)) { "The module returned no supported stream URL" }
    val reportedTrackId = track?.id?.takeIf(String::isNotBlank)
    require(reportedTrackId == null || reportedTrackId == expectedTrackId) { "The module returned a different recording" }
    require(expiresAt == null || expiresAt > Clock.System.now().epochSeconds) { "The module stream has expired" }
    return this
}

@Serializable
data class ModuleStreamTrack(
    @SerialName("id") val id: String = "",
    @SerialName("audioQuality") val audioQuality: String = "",
    @SerialName("mimeType") val mimeType: String? = null,
    @SerialName("format") val format: String? = null,
    @SerialName("codec") val codec: String? = null,
    @SerialName("bitDepth") val bitDepth: Int? = null,
    @SerialName("sampleRate") val sampleRate: Double? = null,
    @SerialName("bitrate") val bitrate: Int? = null,
    @SerialName("audioModes") val audioModes: List<String>? = null,
)
