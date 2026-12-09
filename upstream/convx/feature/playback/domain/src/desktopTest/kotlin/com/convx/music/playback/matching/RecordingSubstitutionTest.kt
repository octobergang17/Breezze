package com.convx.music.playback.matching

import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.assertFalse

class RecordingSubstitutionTest {
    private fun match(title: String, artist: String = "Tarkan", seconds: Int? = 210, wanted: String = "Şımarık") =
        RecordingSubstitution.matches(wanted, listOf("Tarkan"), 210, title, listOf(artist), seconds)

    @Test fun acceptsEquivalentPackagingAndAccents() {
        assertTrue(match("Simarik"))
        assertTrue(match("Şımarık (Official Audio)"))
    }

    @Test fun rejectsWrongEditArtistAndDuration() {
        assertFalse(match("Şımarık (Live)"))
        assertFalse(match("Şımarık (Remix)"))
        assertFalse(match("Şımarık", "Another Artist"))
        assertFalse(match("Şımarık", seconds = 60))
        assertFalse(match("Şımarık", seconds = null))
        assertFalse(match("Şımarık Extended", wanted = "Şımarık"))
    }
}
