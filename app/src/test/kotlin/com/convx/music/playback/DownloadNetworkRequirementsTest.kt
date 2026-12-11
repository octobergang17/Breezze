package com.convx.music.playback

import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.scheduler.Requirements
import org.junit.Assert.assertEquals
import org.junit.Test

@UnstableApi
class DownloadNetworkRequirementsTest {
    @Test
    fun unmeteredSettingRequiresUnmeteredConnection() {
        assertEquals(
            Requirements.NETWORK or Requirements.NETWORK_UNMETERED,
            downloadNetworkRequirements(true).requirements,
        )
    }

    @Test
    fun disablingRestrictionStillRequiresConnectivity() {
        assertEquals(Requirements.NETWORK, downloadNetworkRequirements(false).requirements)
    }
}
