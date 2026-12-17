package com.convx.music.ui

import com.convx.music.constants.AppFont
import org.junit.Assert.assertEquals
import org.junit.Test

class AppFontTest {
    @Test fun restoresTheLicensedSansFlexSelectionForLegacyGoogleSansPreferences() {
        assertEquals(AppFont.SANS_FLEX, AppFont.fromValue("google_sans"))
    }

    @Test fun restoresEveryCurrentTypefaceAndFallsBackForUnknownValues() {
        AppFont.entries.forEach { font -> assertEquals(font, AppFont.fromValue(font.value)) }
        assertEquals(AppFont.SYSTEM, AppFont.fromValue("unknown"))
    }
}
