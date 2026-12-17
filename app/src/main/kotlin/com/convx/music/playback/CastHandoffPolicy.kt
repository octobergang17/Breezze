package com.convx.music.playback

data class CastHandoffDecision(
    val positionMs: Long,
    val resumeLocalPlayback: Boolean,
)

/** Carries the Cast clock home only when the listener explicitly chose this phone. */
internal fun decideCastHandoff(
    resumeRequested: Boolean,
    receiverWasPlaying: Boolean,
    positionMs: Long,
): CastHandoffDecision = CastHandoffDecision(
    positionMs = positionMs.coerceAtLeast(0L),
    resumeLocalPlayback = resumeRequested && receiverWasPlaying,
)
