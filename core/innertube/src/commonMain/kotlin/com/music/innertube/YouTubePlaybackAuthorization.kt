package com.music.innertube

// Direct provider transport requires a Breezze playback agreement and a verified grant.
// The built-in native adapter currently has neither.
const val NATIVE_YOUTUBE_DIRECT_MEDIA_ENABLED = false

class YouTubeNativeMediaUnavailable : Exception("This source has no authorized native playback connection.")

class YouTubePlaybackDenied : Exception("YouTube reported playback unavailable.")

/** A playback denial is terminal within this provider, including across client fallbacks. */
fun requireYouTubePlaybackAuthorization(status: String) {
    if (status != "OK") throw YouTubePlaybackDenied()
}

fun isYouTubePlaybackAuthorizationDenied(httpStatus: Int): Boolean =
    httpStatus == 401 || httpStatus == 403 || httpStatus == 451
