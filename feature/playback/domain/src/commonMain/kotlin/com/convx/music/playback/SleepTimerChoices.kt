/*
 * Duration selection adapted from BitChord's playback/SleepTimer.kt.
 * Upstream copyright and license notices are retained in upstream/bit_chord.
 */
package com.convx.music.playback

import kotlin.math.roundToInt

/** Shared picker policy; independent of player, UI and Android clock. */
object SleepTimerChoices {
    val presets = listOf(15, 30, 45, 60)
    const val STEP_MINUTES = 5
    const val MAX_MINUTES = 720
    const val DEFAULT_MINUTES = 30

    fun minutesAt(fraction: Float): Int {
        val safe = fraction.takeIf(Float::isFinite)?.coerceIn(0f, 1f) ?: fractionOf(DEFAULT_MINUTES)
        val raw = STEP_MINUTES + safe * (MAX_MINUTES - STEP_MINUTES)
        return (raw / STEP_MINUTES).roundToInt() * STEP_MINUTES
    }

    fun fractionOf(minutes: Int): Float =
        (minutes.coerceIn(STEP_MINUTES, MAX_MINUTES) - STEP_MINUTES).toFloat() /
            (MAX_MINUTES - STEP_MINUTES)

    fun normalize(minutes: Float): Int =
        if (minutes.isFinite()) minutesAt((minutes - STEP_MINUTES) / (MAX_MINUTES - STEP_MINUTES))
        else DEFAULT_MINUTES
}
