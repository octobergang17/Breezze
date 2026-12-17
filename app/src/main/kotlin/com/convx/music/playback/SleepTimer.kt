/**
 * Convx Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.convx.music.playback

import android.os.SystemClock
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import kotlinx.coroutines.CoroutineScope

class SleepTimer(
    scope: CoroutineScope,
    var player: Player,
) : Player.Listener {
    val sharedPolicy = PlaybackSleepTimer(
        scope = scope,
        nowMillis = SystemClock::elapsedRealtime,
        pausePlayback = { player.pause() },
    )

    // A crossfade changes the active track before the outgoing track reaches its end.
    val allowsCrossfade: Boolean get() = !sharedPolicy.state.value.pauseWhenTrackEnds

    fun start(minute: Int) {
        sharedPolicy.start(minute)
    }

    fun clear() = sharedPolicy.clear()

    override fun onMediaItemTransition(
        mediaItem: MediaItem?,
        reason: Int,
    ) {
        if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO || reason == Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT) {
            pauseAtSongEnd()
        }
    }

    override fun onPlaybackStateChanged(
        @Player.State playbackState: Int,
    ) {
        if (playbackState == Player.STATE_ENDED) pauseAtSongEnd()
    }

    private fun pauseAtSongEnd() {
        sharedPolicy.onTrackEnded()
    }
}
