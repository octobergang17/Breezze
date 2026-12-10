package com.breezze.desktop

import com.convx.music.playback.PlaybackCheckpoint

/** Local file tokens are valid only for the current session. Do not persist them or
 * associate the removed track's position with a different recording after restart.
 */
internal fun desktopCheckpoint(checkpoint: PlaybackCheckpoint): PlaybackCheckpoint {
    val normalized = checkpoint.normalized()
    val retained = normalized.queue.withIndex().filter { it.value.providerId != SelectedLocalAudio.PROVIDER_ID }
    val index = retained.indexOfFirst { it.index == normalized.currentIndex }
    return normalized.copy(
        queue = retained.map { it.value },
        currentIndex = index,
        positionMs = if (index >= 0) normalized.positionMs else 0L,
    ).normalized()
}
