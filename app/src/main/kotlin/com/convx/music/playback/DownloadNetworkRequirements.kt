/*
 * Download network policy adapted from BitChord AppSettings.wifiOnlyDownloads.
 * Upstream copyright and license notices remain in upstream/bit_chord.
 */
package com.convx.music.playback

import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.scheduler.Requirements

/** Metered Wi-Fi and cellular are treated alike; the scheduler resumes on an eligible network. */
@UnstableApi
internal fun downloadNetworkRequirements(unmeteredOnly: Boolean): Requirements =
    Requirements(if (unmeteredOnly) Requirements.NETWORK_UNMETERED else Requirements.NETWORK)
