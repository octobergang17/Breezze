package com.convx.music.playback.matching

import kotlin.math.abs

/**
 * Conservative automatic recording substitution. BitChord supplies title parsing
 * and matching; Breezze refuses uncorroborated identity rather than playing a
 * different recording under the same queue row. No network access here.
 */
object RecordingSubstitution {
    const val MAX_DURATION_DRIFT_SECONDS = 5

    fun matches(
        wantedTitle: String,
        wantedArtists: List<String>,
        wantedDuration: Int?,
        candidateTitle: String,
        candidateArtists: List<String>,
        candidateDuration: Int?,
        candidateAlbum: String? = null,
    ): Boolean {
        if (wantedDuration == null || candidateDuration == null ||
            wantedDuration <= 0 || candidateDuration <= 0 ||
            abs(wantedDuration.toLong() - candidateDuration.toLong()) > MAX_DURATION_DRIFT_SECONDS
        ) return false
        val wantedArtist = wantedArtists.filter { it.isNotBlank() }.joinToString(", ")
        val candidateArtist = candidateArtists.filter { it.isNotBlank() }.joinToString(", ")
        if (!TrackMatcher.sharesArtist(wantedArtist, candidateArtist)) return false
        val wanted = TrackMatcher.parseTitle(wantedTitle, wantedArtist)
        val candidate = TrackMatcher.parseTitle(candidateTitle, candidateArtist)
        if (wanted.core.isBlank() || candidate.core.isBlank() ||
            (wanted.core != candidate.core && !TrackMatcher.isTranslationMatch(wanted, candidate)) ||
            wanted.versions != candidate.versions
        ) return false

        return TrackMatcher.score(
            Song(
                title = candidateTitle,
                artist = candidateArtist,
                durationText = "${candidateDuration / 60}:${candidateDuration % 60}",
                albumName = candidateAlbum,
            ),
            TrackMatcher.Target(wantedTitle, wantedArtist, wantedDuration),
        ) != null
    }
}
