package com.convx.music.modules

import com.convx.music.playback.PlaybackRequestTrack
import com.music.spine.ModuleSearchResult
import kotlin.math.abs

/** Conservative substitution policy adapted from #198's BitChord-derived
 * RecordingSubstitution: require corroborating artist and runtime evidence.
 * Keep this common implementation authoritative for Android, iOS and desktop.
 */
internal fun ModuleSearchResult.matches(request: PlaybackRequestTrack): Boolean {
    val title = normalizedIdentity(request.title)
    if (id.isBlank() || title.isEmpty() || normalizedIdentity(this.title) != title) return false
    val wantedArtists = request.artists.flatMap(::artistIdentities).toSet()
    val candidateArtists = artistIdentities(artist).toSet()
    if (wantedArtists.isEmpty() || wantedArtists.intersect(candidateArtists).isEmpty()) return false
    val expectedMillis = request.durationMs?.takeIf { it > 0 } ?: return false
    if (duration <= 0) return false
    return abs(duration.toLong() * 1_000L - expectedMillis) <= 5_000L
}

private val artistSeparators = Regex("""\s*(?:[,;&/、，]|\b(?:feat\.?|ft\.?|featuring)\s+)\s*""", RegexOption.IGNORE_CASE)
private fun artistIdentities(value: String): List<String> =
    value.split(artistSeparators).map(::normalizedIdentity).filter(String::isNotBlank)

private fun normalizedIdentity(value: String): String = moduleUnicodeCompatibilityDecomposition(value)
    .filterNot { it.category in setOf(CharCategory.NON_SPACING_MARK, CharCategory.COMBINING_SPACING_MARK, CharCategory.ENCLOSING_MARK) }
    .lowercase()
    .replace(Regex("""\s*[\[(](?:feat\.?|ft\.?|featuring)\s+[^\])]*[\])]"""), "")
    .map { if (it.isLetterOrDigit()) it else ' ' }.joinToString("")
    .split(' ').filter(String::isNotBlank).joinToString(" ")
