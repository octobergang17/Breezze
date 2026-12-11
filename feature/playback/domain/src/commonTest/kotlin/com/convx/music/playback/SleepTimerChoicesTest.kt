package com.convx.music.playback

import kotlin.test.Test
import kotlin.test.assertEquals

class SleepTimerChoicesTest {
    @Test
    fun allFiveMinuteIncrementsRoundTrip() {
        for (minutes in 5..720 step 5) {
            assertEquals(minutes, SleepTimerChoices.minutesAt(SleepTimerChoices.fractionOf(minutes)))
        }
    }

    @Test
    fun clampsAndRejectsNonFiniteValues() {
        assertEquals(5, SleepTimerChoices.minutesAt(-1f))
        assertEquals(720, SleepTimerChoices.minutesAt(2f))
        assertEquals(30, SleepTimerChoices.minutesAt(Float.NaN))
        assertEquals(30, SleepTimerChoices.normalize(Float.POSITIVE_INFINITY))
        assertEquals(35, SleepTimerChoices.normalize(33f))
        assertEquals(720, SleepTimerChoices.normalize(1000f))
    }
}
