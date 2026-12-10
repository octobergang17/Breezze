package com.convx.music.playback.dj

import com.music.bitchord.data.settings.AutomixPerformanceMode
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BulkAnalysisSchedulingTest {
    @Test fun efficientModeDefersBulkWorkWhenAudioNeedsCpu() {
        assertTrue(LibraryAnalysis.shouldDeferBulkAnalysis(AutomixPerformanceMode.EFFICIENT, true))
        assertFalse(LibraryAnalysis.shouldDeferBulkAnalysis(AutomixPerformanceMode.EFFICIENT, false))
        assertFalse(LibraryAnalysis.shouldDeferBulkAnalysis(AutomixPerformanceMode.BALANCED, true))
        assertFalse(LibraryAnalysis.shouldDeferBulkAnalysis(AutomixPerformanceMode.PERFORMANCE, true))
    }
}
