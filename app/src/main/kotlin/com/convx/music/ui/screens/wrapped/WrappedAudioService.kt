/**
 * Convx Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.convx.music.ui.screens.wrapped

import android.content.Context
import android.net.ConnectivityManager
import android.net.Uri
import androidx.core.net.toUri
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import com.convx.music.constants.AudioQuality
import com.convx.music.utils.YTPlayerUtils
import com.convx.music.utils.dataStore
import com.convx.music.utils.get
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import timber.log.Timber

class WrappedAudioService(
    private val context: Context,
) {
    private val scope = CoroutineScope(Dispatchers.Main + SupervisorJob())
    private val connectivityManager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    private var player: ExoPlayer? = null
    private var playbackJob: Job? = null
    private var paused = false

    private val _isMuted = MutableStateFlow(true)
    val isMuted = _isMuted.asStateFlow()

    private fun initPlayer() {
        if (player == null) {
            player = ExoPlayer.Builder(context).build().apply {
                volume = if (_isMuted.value) 0f else 1f
                addListener(object : Player.Listener {
                    override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                        Timber.tag("WrappedAudioService").e(error, "Player error")
                    }
                })
            }
        }
    }

    fun toggleMute() {
        _isMuted.value = !_isMuted.value
        player?.volume = if (_isMuted.value) 0f else 1f
    }

    fun playTrack(songId: String?) {
        val currentPlayer = player
        if (
            songId != null && currentPlayer != null &&
            currentPlayer.currentMediaItem?.mediaId == songId && currentPlayer.playerError == null
        ) {
            if (!paused) currentPlayer.play()
            return
        }
        playbackJob?.cancel()
        currentPlayer?.pause()
        currentPlayer?.clearMediaItems()
        if (songId == null) return

        playbackJob = scope.launch {
            try {
                val songUri = getSongUri(songId) ?: return@launch
                initPlayer()
                player?.apply {
                    setMediaItem(MediaItem.Builder().setUri(songUri).setMediaId(songId).build())
                    if (songUri.scheme != "content") seekTo(30_000L)
                    prepare()
                    if (!paused) play()
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                Timber.tag("WrappedAudioService").e(e, "Error during playback preparation")
            }
        }
    }

    private suspend fun getSongUri(songId: String): Uri? {
        when (wrappedClipSource(songId)) {
            WrappedClipSource.MEDIA_STORE -> return songId.toUri()
            WrappedClipSource.YOUTUBE -> Unit
            null -> return null
        }
        return try {
            val audioQuality = context.dataStore.get(com.convx.music.constants.AudioQualityKey).let {
                AudioQuality.valueOf(it ?: AudioQuality.AUTO.name)
            }
            val playbackData = withContext(Dispatchers.IO) {
                YTPlayerUtils.playerResponseForPlayback(
                    videoId = songId,
                    audioQuality = audioQuality,
                    connectivityManager = connectivityManager,
                ).getOrNull()
            }
            val streamUrl = playbackData?.streamUrl
            if (streamUrl.isNullOrBlank()) {
                Timber.tag("WrappedAudio").w("No stream available for $songId.")
                null
            } else {
                streamUrl.toUri()
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            Timber.tag("WrappedAudio").e(e, "Failed to resolve URL for $songId.")
            null
        }
    }

    fun pause() {
        paused = true
        player?.pause()
    }

    fun resume() {
        paused = false
        player?.takeIf { it.currentMediaItem != null }?.play()
    }

    fun release() {
        scope.cancel()
        player?.release()
        player = null
        Timber.tag("WrappedAudioService").d("Player released.")
    }
}
