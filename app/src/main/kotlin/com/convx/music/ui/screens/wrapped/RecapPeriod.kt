/**
 * Convx Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.convx.music.ui.screens.wrapped

import java.time.LocalDate
import java.time.Month
import java.time.ZoneOffset

internal data class RecapPeriod(val year: Int) {
    // Room stores local listening-history dates as UTC-encoded wall times.
    val startTimestamp = LocalDate.of(year, 1, 1).atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli()
    val endTimestampExclusive = LocalDate.of(year + 1, 1, 1).atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli()

    companion object {
        fun forDate(date: LocalDate): RecapPeriod =
            RecapPeriod(if (date.month == Month.DECEMBER) date.year else date.year - 1)

        fun isSeason(date: LocalDate): Boolean = date.month == Month.DECEMBER || date.month == Month.JANUARY
    }
}
