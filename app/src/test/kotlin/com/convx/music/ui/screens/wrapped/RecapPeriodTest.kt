package com.convx.music.ui.screens.wrapped

import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RecapPeriodTest {
    @Test
    fun decemberAndJanuaryReferToTheSameRecap() {
        val december = LocalDate.of(2026, 12, 1)
        val january = LocalDate.of(2027, 1, 1)
        val february = LocalDate.of(2027, 2, 1)

        assertEquals(2026, RecapPeriod.forDate(december).year)
        assertEquals(RecapPeriod.forDate(december), RecapPeriod.forDate(january))
        assertEquals(2026, RecapPeriod.forDate(february).year)
        assertTrue(RecapPeriod.isSeason(december))
        assertTrue(RecapPeriod.isSeason(january))
        assertFalse(RecapPeriod.isSeason(february))
        assertEquals(2027, RecapPeriod.forDate(LocalDate.of(2027, 12, 1)).year)
    }

    @Test
    fun databaseBoundsIncludeBothBoundaryMillisecondsOfTheLeapYear() {
        val period = RecapPeriod(2028)

        assertEquals(encodedLocalTime("2028-01-01T00:00:00"), period.startTimestamp)
        assertEquals(encodedLocalTime("2028-12-31T23:59:59.999"), period.endTimestampExclusive - 1)
        assertEquals(encodedLocalTime("2029-01-01T00:00:00"), period.endTimestampExclusive)
        assertEquals(366L * 24 * 60 * 60 * 1_000, period.endTimestampExclusive - period.startTimestamp)
    }

    private fun encodedLocalTime(value: String): Long =
        LocalDateTime.parse(value).toInstant(ZoneOffset.UTC).toEpochMilli()
}
