package com.convx.music.designsystem

import androidx.compose.ui.graphics.Color
import com.convx.music.ui.ios.foundation.darkIosColors
import com.convx.music.ui.ios.foundation.lightIosColors
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals

class BreezzePaletteTest {
    @Test
    fun darkSurfacesAndControlsUseBreezzeIdentity() {
        val palette = darkIosColors()
        assertEquals(Color.Black, ConvxDesignTokens.Colors.Background)
        assertEquals(Color.Black, palette.systemBackground)
        assertEquals(Color.Black, palette.systemGroupedBackground)
        assertEquals(Color.White, palette.accent)
        assertEquals(Color.Black, palette.onAccent)
        assertNotEquals(Color.Black, palette.secondarySystemBackground)
        assertNotEquals(palette.accent, palette.systemRed)
    }

    @Test
    fun lightAndCustomAccentsRemainReadable() {
        val light = lightIosColors()
        assertEquals(Color.Black, light.accent)
        assertEquals(Color.White, light.onAccent)
        assertEquals(Color.White, darkIosColors(Color.Black).onAccent)
        assertEquals(Color.Black, darkIosColors(Color.White).onAccent)
    }
}
