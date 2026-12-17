package com.convx.music.ui.screens.wrapped

/** Picks the recap conclusion from genuine listener history, never a fixed donor track. */
internal fun wrappedConclusionTrack(trackIds: List<String>): String? =
    trackIds.firstOrNull { it.isNotBlank() }

internal enum class WrappedClipSource { MEDIA_STORE, YOUTUBE }

private val mediaStoreAudio = Regex("content://media/[A-Za-z0-9_-]+/audio/media/[0-9]+")
private val youtubeVideoId = Regex("[A-Za-z0-9_-]{11}")

// Adapted from BitChord's YearClipPlayer.clipFor and BestParts.isYouTubeId.
// Only accept local URIs in the form produced by LocalAudioScanner.
internal fun wrappedClipSource(songId: String): WrappedClipSource? = when {
    mediaStoreAudio.matches(songId) -> WrappedClipSource.MEDIA_STORE
    youtubeVideoId.matches(songId) -> WrappedClipSource.YOUTUBE
    else -> null
}
