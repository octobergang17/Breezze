package com.music.innertube

class YouTubePlaybackDenied : Exception("YouTube reported playback unavailable.")

/** A playback denial is terminal within this provider, including across client fallbacks. */
fun requireYouTubePlaybackAuthorization(status: String) {
    if (status != "OK") throw YouTubePlaybackDenied()
}

fun isYouTubePlaybackAuthorizationDenied(httpStatus: Int): Boolean =
    httpStatus == 401 || httpStatus == 403 || httpStatus == 451
