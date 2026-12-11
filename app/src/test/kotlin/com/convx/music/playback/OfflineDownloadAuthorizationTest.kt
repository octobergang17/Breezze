package com.convx.music.playback

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineDownloadAuthorizationTest {
    @Test
    fun permitsDeviceFilesAndConfiguredNetworkIdentities() {
        val owned = listOf(
            "content://app.provider/document/42",
            "file:///storage/emulated/0/Music/track.m4a",
            "/storage/emulated/0/Music/track.m4a",
            "convx-network://music-library/Music/track.m4a",
        )
        owned.forEach { source -> assertTrue(source, canDownloadOwnedMedia(source, source)) }
    }

    @Test
    fun rejectsPlaybackLinksRemoteIdentifiersAndMismatchedCacheKeys() {
        val remote = listOf("abcdefghijk", "https://media.example.invalid/track", "module:addon:recording",
            "http://localhost/music.mp3", "file://remote.example/music.mp3",
            "file:///data/user/0/private.xml", "file:///storage/%2E%2E/data/private.xml",
            "/storage/../../data/private.xml", "convx-network://server/../track.m4a", "convx-network://server/")
        remote.forEach { source -> assertFalse(source, canDownloadOwnedMedia(source, source)) }

        val file = "file:///storage/emulated/0/Music/track.m4a"
        assertFalse(canDownloadOwnedMedia("abcdefghijk", file))
        assertFalse(canDownloadOwnedMedia(file, file, "another-recording"))
        assertFalse(canDownloadOwnedMedia("$file#hq", "$file#hq"))
    }
}
