package com.convx.music.modules

import com.convx.music.playback.PlaybackRequestTrack
import com.music.spine.ModuleSearchResult
import kotlin.math.abs

/** Conservative substitution policy adapted from #198's BitChord-derived
 * RecordingSubstitution: require corroborating artist and runtime evidence.
 * Keep this common implementation authoritative for Android, iOS and desktop.
 */
internal fun ModuleSearchResult.matches(request: PlaybackRequestTrack): Boolean =
    id.isNotBlank() && matchesRecordingIdentity(
        request.title, request.artists, request.durationMs,
        title, listOf(artist), duration,
    )

/** Shared conservative substitution gate for native and module provider candidates.
 * A metadata match is not an entitlement or proof of identical mastering.
 */
fun matchesRecordingIdentity(
    wantedTitle: String,
    wantedArtistNames: List<String>,
    wantedDurationMs: Long?,
    candidateTitle: String,
    candidateArtistNames: List<String>,
    candidateDurationSeconds: Int?,
): Boolean {
    val title = normalizedIdentity(wantedTitle)
    if (title.isEmpty() || normalizedIdentity(candidateTitle) != title) return false
    val wantedArtists = wantedArtistNames.flatMap(::artistIdentities).distinct()
    val candidateArtists = candidateArtistNames.flatMap(::artistIdentities).distinct()
    if (wantedArtists.isEmpty() || wantedArtists.first() != candidateArtists.firstOrNull()) return false
    // A provider may omit guest credits. Conflicting credits, when present on both, rule out substitution.
    if (wantedArtists.size > 1 && candidateArtists.size > 1 && wantedArtists.toSet() != candidateArtists.toSet()) return false
    val expectedMillis = wantedDurationMs?.takeIf { it > 0 } ?: return false
    val duration = candidateDurationSeconds?.takeIf { it > 0 } ?: return false
    return abs(duration.toLong() * 1_000L - expectedMillis) <= 5_000L
}

private val artistSeparators = Regex("""\s*(?:[,;、，]|\b(?:feat\.?|ft\.?|featuring)\s+)\s*|\s+[&/]\s+""", RegexOption.IGNORE_CASE)
private fun artistIdentities(value: String): List<String> =
    value.split(artistSeparators).map(::normalizedIdentity).filter(String::isNotBlank)

private fun normalizedIdentity(value: String): String = moduleUnicodeCompatibilityDecomposition(value)
    .filterNot { it.category in setOf(CharCategory.NON_SPACING_MARK, CharCategory.COMBINING_SPACING_MARK, CharCategory.ENCLOSING_MARK) }
    .lowercase()
    .replace(Regex("""\s*[\[(](?:feat\.?|ft\.?|featuring)\s+[^\])]*[\])]"""), "")
    .map { if (it.isLetterOrDigit()) it else ' ' }.joinToString("")
    .split(' ').filter(String::isNotBlank).joinToString(" ")
