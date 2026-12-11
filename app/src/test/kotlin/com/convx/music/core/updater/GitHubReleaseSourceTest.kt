package com.convx.music.core.updater

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GitHubReleaseSourceTest {
    @Test
    fun acceptsAssetsFromBreezzeReleases() {
        assertTrue(GitHubReleaseSource.isBreezzeAsset(
            "https://github.com/octobergang17/Breezze/releases/download/v2.0.5/breezze-universal-foss.apk",
        ))
    }

    @Test
    fun rejectsAssetsOutsideBreezzeReleases() {
        assertFalse(GitHubReleaseSource.isBreezzeAsset(
            "https://github.com/cosmictaserdev-creator/Convx/releases/download/v2.0.5/convx.apk",
        ))
        assertFalse(GitHubReleaseSource.isBreezzeAsset(
            "https://github.com/octobergang17/Breezze/releases/download/%2e%2e/other.apk",
        ))
    }
}
