package com.convx.music.library

import kotlinx.serialization.json.*

/** Metadata only. IDs are legacy Breezze recording identities, not playable URLs.
 * Provider matching and authorization belong to the catalog adapter, not this codec.
 */
data class PortableRecording(val id: String, val title: String, val artist: String)
data class PortablePlaylist(val name: String, val tracks: List<PortableRecording>)

object BreezzePlaylistCodec {
    const val MAX_BYTES = 1024 * 1024
    const val MAX_TRACKS = 1000
    private const val PREFIX = "urn:breezze:track:"
    private val youtube = Regex("[A-Za-z0-9_-]{11}")
    private val archive = Regex("archive:[A-Za-z0-9][A-Za-z0-9._-]{0,99}")
    private val commons = Regex("commons:[1-9][0-9]{0,11}")
    private val addon = Regex("addon:[a-z][a-z0-9-]{0,19}:[A-Za-z0-9][A-Za-z0-9._:-]{0,119}")

    fun validId(id: String): Boolean =
        youtube.matches(id) || commons.matches(id) ||
            (!id.contains("..") && (archive.matches(id) || addon.matches(id)))

    private fun JsonElement?.string(): String? =
        (this as? JsonPrimitive)?.takeIf { it.isString }?.content
    private fun clean(value: String?, limit: Int): String = value.orEmpty().trim().take(limit)

    // Bound nesting before parsing untrusted input, including malformed JSON.
    private fun checkDepth(raw: String) {
        var depth = 0
        var quoted = false
        var escaped = false
        for (ch in raw) {
            if (quoted) {
                if (escaped) escaped = false
                else if (ch == '\\') escaped = true
                else if (ch == '"') quoted = false
            } else when (ch) {
                '"' -> quoted = true
                '{', '[' -> { depth++; require(depth <= 32) { "Playlist nesting exceeds limit" } }
                '}', ']' -> { depth--; require(depth >= 0) { "Invalid playlist JSON" } }
            }
        }
        require(!quoted && depth == 0) { "Invalid playlist JSON" }
    }

    fun parseJspf(raw: String): PortablePlaylist {
        require(raw.length <= MAX_BYTES && raw.encodeToByteArray().size <= MAX_BYTES) { "Playlist exceeds 1 MiB" }
        checkDepth(raw)
        val root = Json.parseToJsonElement(raw) as? JsonObject ?: error("Invalid playlist JSON")
        val playlist = root["playlist"] as? JsonObject ?: error("Missing playlist")
        val rows = playlist["track"] as? JsonArray ?: error("Missing playlist tracks")
        require(rows.size <= MAX_TRACKS) { "Too many playlist tracks" }
        val seen = mutableSetOf<String>()
        val tracks = rows.mapNotNull { item ->
            val row = item as? JsonObject ?: return@mapNotNull null
            val identifiers = row["identifier"]
            val ids = (identifiers as? JsonArray)?.toList() ?: listOfNotNull(identifiers)
            val candidates = ids.mapNotNull { it.string() }
                .filter { it.startsWith(PREFIX) }
                .map { it.removePrefix(PREFIX) }
                .filter(::validId).distinct()
            val id = candidates.singleOrNull() ?: return@mapNotNull null
            val title = clean(row["title"].string(), 200)
            val artist = clean(row["creator"].string(), 200)
            if (title.isEmpty() || artist.isEmpty() || !seen.add(id)) null
            else PortableRecording(id, title, artist)
        }
        require(tracks.isNotEmpty()) { "No supported Breezze recording identities" }
        return PortablePlaylist(clean(playlist["title"].string(), 80).ifEmpty { "Imported playlist" }, tracks)
    }

    private fun normalized(tracks: List<PortableRecording>): List<PortableRecording> {
        require(tracks.size <= MAX_TRACKS) { "Too many playlist tracks to export" }
        return tracks.filter { validId(it.id) }
            .map { it.copy(title = clean(it.title, 200), artist = clean(it.artist, 200)) }
            .filter { it.title.isNotEmpty() && it.artist.isNotEmpty() }.distinctBy { it.id }
            .also { require(it.isNotEmpty()) { "No supported Breezze recording identities to export" } }
    }

    fun exportJspf(playlist: PortablePlaylist): String {
        val body = buildJsonObject {
            put("playlist", buildJsonObject {
                put("title", clean(playlist.name, 80))
                put("track", buildJsonArray {
                    for (track in normalized(playlist.tracks)) add(buildJsonObject {
                        put("identifier", buildJsonArray { add(JsonPrimitive(PREFIX + track.id)) })
                        put("title", track.title)
                        put("creator", track.artist)
                    })
                })
            })
        }.toString()
        require(body.encodeToByteArray().size <= MAX_BYTES) { "Playlist exceeds 1 MiB" }
        return body
    }

    private fun csvCell(value: String): String {
        val first = value.firstOrNull { !it.isWhitespace() && it.code > 31 }
        val safe = if (first != null && first in "=+-@") "'" + value else value
        return "\"" + safe.replace("\"", "\"\"") + "\""
    }

    fun exportCsv(tracks: List<PortableRecording>): String = buildString {
        append("recording_id,title,artist\r\n")
        for (track in normalized(tracks)) {
            append(listOf(track.id, track.title, track.artist).joinToString(",") { csvCell(it) })
            append("\r\n")
        }
    }
}
