package com.convx.music.playback

import android.content.Context
import android.net.Uri
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.Timeline
import androidx.mediarouter.media.MediaRouteSelector
import androidx.mediarouter.media.MediaRouter
import com.google.android.gms.cast.CastMediaControlIntent
import com.google.android.gms.cast.MediaInfo
import com.google.android.gms.cast.MediaMetadata
import com.google.android.gms.cast.MediaQueueItem
import com.google.android.gms.cast.MediaSeekOptions
import com.google.android.gms.cast.MediaStatus
import com.google.android.gms.cast.framework.CastContext
import com.google.android.gms.cast.framework.CastSession
import com.google.android.gms.cast.framework.SessionManager
import com.google.android.gms.cast.framework.SessionManagerListener
import com.google.android.gms.cast.framework.media.RemoteMediaClient
import com.google.android.gms.common.images.WebImage
import com.convx.music.extensions.metadata
import com.convx.music.models.MediaMetadata as AppMediaMetadata
import com.convx.music.ui.utils.resize
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import timber.log.Timber

private const val CAST_QUEUE_CONTEXT_ITEMS = 2

/**
 * Coordinates Cast device discovery, sessions, playback, and local/remote synchronization.
 */
class CastConnectionHandler(
    private val context: Context,
    private val scope: CoroutineScope,
    private val musicService: MusicService
) {
    private var castContext: CastContext? = null
    private var sessionManager: SessionManager? = null
    private var mediaRouter: MediaRouter? = null
    private var routeSelector: MediaRouteSelector? = null
    private var remoteMediaClient: RemoteMediaClient? = null
    private val handoff = CastHandoffPolicy<CastSession>()
    
    private val _isCasting = MutableStateFlow(false)
    val isCasting: StateFlow<Boolean> = _isCasting.asStateFlow()
    
    private val _isConnecting = MutableStateFlow(false)
    val isConnecting: StateFlow<Boolean> = _isConnecting.asStateFlow()
    
    private val _castDeviceName = MutableStateFlow<String?>(null)
    val castDeviceName: StateFlow<String?> = _castDeviceName.asStateFlow()
    
    private val _castPosition = MutableStateFlow(0L)
    val castPosition: StateFlow<Long> = _castPosition.asStateFlow()
    
    private val _castDuration = MutableStateFlow(0L)
    val castDuration: StateFlow<Long> = _castDuration.asStateFlow()
    
    private val _castIsPlaying = MutableStateFlow(false)
    val castIsPlaying: StateFlow<Boolean> = _castIsPlaying.asStateFlow()
    
    private val _castIsBuffering = MutableStateFlow(false)
    val castIsBuffering: StateFlow<Boolean> = _castIsBuffering.asStateFlow()
    
    private val _castVolume = MutableStateFlow(1.0f)
    val castVolume: StateFlow<Float> = _castVolume.asStateFlow()
    
    private var sessionScope: CoroutineScope? = null
    private var currentMediaId: String? = null
    private val queueCursor = CastQueueCursor()
    private val queueLoader = CastQueueLoader()
    private val selectionGuard = CastSelectionGuard()

    // A seek originating on the receiver must not suppress a subsequent tap on another track.
    val isSyncingFromCast: Boolean
        get() = currentMediaId != null && currentMediaId == musicService.player.currentMediaItem?.mediaId
    
    private val remoteMediaClientCallback = object : RemoteMediaClient.Callback() {
        override fun onStatusUpdated() {
            remoteMediaClient?.let { client ->
                val mediaStatus = client.mediaStatus
                val playerState = mediaStatus?.playerState
                // Show as "playing" when playing OR buffering/loading (so pause icon shows during buffering)
                _castIsPlaying.value = playerState == MediaStatus.PLAYER_STATE_PLAYING ||
                                       playerState == MediaStatus.PLAYER_STATE_BUFFERING ||
                                       playerState == MediaStatus.PLAYER_STATE_LOADING
                _castIsBuffering.value = playerState == MediaStatus.PLAYER_STATE_BUFFERING || 
                                         playerState == MediaStatus.PLAYER_STATE_LOADING
                _castDuration.value = client.streamDuration
                
                val currentItemId = mediaStatus?.currentItemId ?: -1
                if (mediaStatus != null) handleCastItemChanged(mediaStatus)
                Timber.d("Cast status updated: playing=${_castIsPlaying.value}, buffering=${_castIsBuffering.value}, itemId=$currentItemId")
            }
        }
        
        override fun onMediaError(error: com.google.android.gms.cast.MediaError) {
            Timber.e("Cast media error: ${error.reason}")
        }
        
        override fun onQueueStatusUpdated() {
            remoteMediaClient?.mediaStatus?.let(::handleCastItemChanged)
        }
    }
    
    private fun cancelQueueLoad() {
        queueLoader.cancel()
        _castIsBuffering.value = false
    }

    private fun syncLocalPlayer(mediaId: String) {
        currentMediaId = mediaId
        val player = musicService.player
        player.pause()
        if (player.currentMediaItem?.mediaId == mediaId) return
        val index = (0 until player.mediaItemCount).firstOrNull { player.getMediaItemAt(it).mediaId == mediaId }
        if (index != null) player.seekTo(index, 0L)
    }

    private fun handleCastItemChanged(status: MediaStatus) {
        val items = status.queueItems
        val index = items.indexOfFirst { it.itemId == status.currentItemId }
        val mediaId = items.getOrNull(index)?.media?.customData?.optString("mediaId")
        if (mediaId.isNullOrBlank() || !selectionGuard.accepts(mediaId)) return
        if (!queueCursor.changed(status.currentItemId, mediaId) || mediaId == currentMediaId) return
        cancelQueueLoad()
        syncLocalPlayer(mediaId)
        if (items.lastIndex - index < CAST_QUEUE_CONTEXT_ITEMS) extendQueueIfNeeded(items)
    }

    /** An append must not outlive a skip or a complete replacement of the receiver queue. */
    private fun extendQueueIfNeeded(items: List<MediaQueueItem>) {
        val session = sessionScope ?: return
        val client = remoteMediaClient ?: return
        val last = items.lastOrNull() ?: return
        val lastId = last.media?.customData?.optString("mediaId") ?: return
        val player = musicService.player
        val index = (0 until player.mediaItemCount).firstOrNull { player.getMediaItemAt(it).mediaId == lastId } ?: return
        val candidates = nextMediaItems(player, player.currentTimeline, index, player.shuffleModeEnabled)
        queueLoader.replace(
            session,
            resolve = {
                candidates.firstNotNullOfOrNull { item -> item.metadata?.let { buildMediaInfo(it) } }
            },
            onFailure = { Timber.w("Cast queue extension failed (%s)", it.javaClass.simpleName) },
        ) { info ->
            if (info != null && client.mediaStatus?.queueItems?.lastOrNull()?.itemId == last.itemId) {
                client.queueAppendItem(MediaQueueItem.Builder(info).build(), null)
            }
        }
    }

    private fun previousMediaItems(
        player: Player,
        timeline: Timeline,
        currentIndex: Int,
        shuffleEnabled: Boolean,
    ): List<MediaItem> {
        if (timeline.isEmpty) return emptyList()

        val previousItems = mutableListOf<MediaItem>()
        var index = currentIndex
        repeat(CAST_QUEUE_CONTEXT_ITEMS) {
            index = timeline.getPreviousWindowIndex(index, Player.REPEAT_MODE_OFF, shuffleEnabled)
            if (index == androidx.media3.common.C.INDEX_UNSET) return previousItems
            // We walk backwards, so prepend each item to restore playback order.
            previousItems.add(0, player.getMediaItemAt(index))
        }
        return previousItems
    }

    private fun nextMediaItems(
        player: Player,
        timeline: Timeline,
        currentIndex: Int,
        shuffleEnabled: Boolean,
    ): List<MediaItem> {
        if (timeline.isEmpty) return emptyList()

        val nextItems = mutableListOf<MediaItem>()
        var index = currentIndex
        repeat(CAST_QUEUE_CONTEXT_ITEMS) {
            index = timeline.getNextWindowIndex(index, Player.REPEAT_MODE_OFF, shuffleEnabled)
            if (index == androidx.media3.common.C.INDEX_UNSET) return nextItems
            nextItems.add(player.getMediaItemAt(index))
        }
        return nextItems
    }

    private suspend fun appendCastQueueItems(
        queueItems: MutableList<MediaQueueItem>,
        mediaItems: List<MediaItem>,
    ) {
        for (item in mediaItems) {
            val metadata = item.metadata ?: continue
            val mediaInfo = buildMediaInfo(metadata) ?: continue
            queueItems.add(MediaQueueItem.Builder(mediaInfo).build())
        }
    }
    
    private fun attachSession(session: CastSession, resumed: Boolean) {
        clearSession()
        queueCursor.reset(resumed)
        handoff.attach(session)
        sessionScope = CoroutineScope(scope.coroutineContext + SupervisorJob(scope.coroutineContext[Job]))
        _isCasting.value = true
        _castDeviceName.value = session.castDevice?.friendlyName
        _castVolume.value = session.volume.toFloat()
        remoteMediaClient = session.remoteMediaClient
        remoteMediaClient?.registerCallback(remoteMediaClientCallback)
        remoteMediaClientCallback.onStatusUpdated()
        startPositionUpdates()
    }

    private fun clearSession() {
        handoff.clear()
        sessionScope?.cancel()
        sessionScope = null
        queueLoader.cancel()
        selectionGuard.cancel()
        remoteMediaClient?.unregisterCallback(remoteMediaClientCallback)
        remoteMediaClient = null
        currentMediaId = null
        queueCursor.reset()
        _isCasting.value = false
        _isConnecting.value = false
        _castDeviceName.value = null
        _castPosition.value = 0L
        _castDuration.value = 0L
        _castIsPlaying.value = false
        _castIsBuffering.value = false
    }

    private val sessionManagerListener = object : SessionManagerListener<CastSession> {
        override fun onSessionStarting(session: CastSession) {
            _isConnecting.value = true
        }

        override fun onSessionStarted(session: CastSession, sessionId: String) {
            if (sessionManager?.currentCastSession !== session) return
            attachSession(session, resumed = false)
            loadCurrentMedia()
        }

        override fun onSessionStartFailed(session: CastSession, error: Int) {
            Timber.e("Cast session start failed: $error")
            if (handoff.session === session) clearSession()
            _isConnecting.value = false
        }

        override fun onSessionEnding(session: CastSession) {
            if (handoff.session !== session) return
            cancelQueueLoad()
            val client = session.remoteMediaClient ?: remoteMediaClient ?: return
            val status = client.mediaStatus ?: return
            val mediaId = status.queueItems.firstOrNull { it.itemId == status.currentItemId }
                ?.media?.customData?.optString("mediaId")
            handoff.capture(
                session, mediaId, client.approximateStreamPosition,
                playing = status.playerState == MediaStatus.PLAYER_STATE_PLAYING,
            )
        }

        override fun onSessionEnded(session: CastSession, error: Int) {
            val player = musicService.player
            val result = handoff.finish(session, player.currentMediaItem?.mediaId, successful = error == 0)
                ?: return
            clearSession()
            result.positionMs?.let { player.seekTo(it) }
            if (result.resumeLocalPlayback) {
                if (player.playbackState == Player.STATE_IDLE) player.prepare()
                player.play()
            } else {
                player.pause()
            }
        }

        override fun onSessionResuming(session: CastSession, sessionId: String) {
            _isConnecting.value = true
        }

        override fun onSessionResumed(session: CastSession, wasSuspended: Boolean) {
            if (sessionManager?.currentCastSession === session) attachSession(session, resumed = true)
        }

        override fun onSessionResumeFailed(session: CastSession, error: Int) {
            if (handoff.session === session) clearSession()
            _isConnecting.value = false
        }

        override fun onSessionSuspended(session: CastSession, reason: Int) {
            if (handoff.session === session) {
                cancelQueueLoad()
                handoff.attach(session)
            }
        }
    }

    fun initialize(): Boolean {
        if (sessionManager != null) return true
        return try {
            castContext = CastContext.getSharedInstance(context)
            sessionManager = castContext?.sessionManager
            mediaRouter = MediaRouter.getInstance(context)
            routeSelector = MediaRouteSelector.Builder()
                .addControlCategory(CastMediaControlIntent.categoryForCast(CastMediaControlIntent.DEFAULT_MEDIA_RECEIVER_APPLICATION_ID))
                .build()
            
            sessionManager?.addSessionManagerListener(sessionManagerListener, CastSession::class.java)
            
            sessionManager?.currentCastSession?.takeIf { it.isConnected }?.let { attachSession(it, resumed = true) }
            true
        } catch (e: Exception) {
            release()
            Timber.e(e, "Failed to initialize Cast")
            false
        }
    }
    
    fun getAvailableRoutes(): List<MediaRouter.RouteInfo> {
        val router = mediaRouter ?: return emptyList()
        val selector = routeSelector ?: return emptyList()
        
        return router.routes.filter { route ->
            route.matchesSelector(selector) && !route.isDefault
        }
    }
    
    fun connectToRoute(route: MediaRouter.RouteInfo) {
        // Ensure we're initialized before trying to connect
        if (mediaRouter == null) {
            initialize()
        }
        _isConnecting.value = true
        mediaRouter?.selectRoute(route)
    }
    
    fun disconnect(resumeOnPhone: Boolean = false) {
        val manager = sessionManager ?: return
        if (!handoff.requestDisconnect(manager.currentCastSession, resumeOnPhone)) return
        manager.endCurrentSession(true)
    }
    
    fun loadCurrentMedia() {
        val metadata = musicService.currentMediaMetadata.value ?: return
        loadMediaWithQueue(metadata)
    }
    
    fun loadMedia(metadata: AppMediaMetadata) {
        loadMediaWithQueue(metadata)
    }
    
    /**
     * Build MediaInfo for a single track
     */
    private suspend fun buildMediaInfo(metadata: AppMediaMetadata): MediaInfo? {
        if (metadata.isLocalFile) return null
        val stream = musicService.getCastStream(metadata.id) ?: return null
        
        val castMetadata = MediaMetadata(MediaMetadata.MEDIA_TYPE_MUSIC_TRACK).apply {
            putString(MediaMetadata.KEY_TITLE, metadata.title)
            putString(MediaMetadata.KEY_ARTIST, metadata.artists.joinToString(", ") { it.name })
            metadata.album?.title?.let { putString(MediaMetadata.KEY_ALBUM_TITLE, it) }
            metadata.thumbnailUrl?.takeIf { it.startsWith("https://") || it.startsWith("http://") }?.let { thumbUrl ->
                // Use high quality thumbnail (1080x1080) for Cast display
                val highQualityUrl = thumbUrl.resize(1080, 1080)
                addImage(WebImage(Uri.parse(highQualityUrl)))
            }
        }
        
        return MediaInfo.Builder(stream.url)
            .setStreamType(MediaInfo.STREAM_TYPE_BUFFERED)
            .setContentType(stream.mimeType)
            .setMetadata(castMetadata)
            .setCustomData(org.json.JSONObject().put("mediaId", metadata.id))
            .build()
    }
    
    /**
     * Load media with queue context to enable skip prev/next buttons on Cast widget
     * Loads up to 5 items: 2 previous, current, and 2 next for smoother transitions
     * Respects shuffle mode when determining prev/next items
     */
    private fun loadMediaWithQueue(metadata: AppMediaMetadata) {
        val session = sessionScope ?: return
        val client = remoteMediaClient ?: return
        val player = musicService.player
        queueCursor.reset()
        selectionGuard.begin(metadata.id)
        currentMediaId = metadata.id
        _castIsBuffering.value = true
        queueLoader.replace(
            session,
            resolve = {
                val index = player.currentMediaItemIndex
                val shuffle = player.shuffleModeEnabled
                val timeline = player.currentTimeline
                // Snapshot both sides before provider lookups suspend and the timeline can change.
                val before = previousMediaItems(player, timeline, index, shuffle)
                val after = nextMediaItems(player, timeline, index, shuffle)
                val items = mutableListOf<MediaQueueItem>()
                appendCastQueueItems(items, before)
                val start = items.size
                val current = buildMediaInfo(metadata) ?: return@replace null
                items.add(MediaQueueItem.Builder(current).build())
                appendCastQueueItems(items, after)
                items.toTypedArray() to start
            },
            onFailure = {
                Timber.w("Cast queue load failed (%s)", it.javaClass.simpleName)
                selectionGuard.cancel(metadata.id)
                _castIsBuffering.value = false
                if (currentMediaId == metadata.id) currentMediaId = null
            },
        ) { queue ->
            if (queue == null || player.currentMediaItem?.mediaId != metadata.id) {
                selectionGuard.cancel(metadata.id)
                _castIsBuffering.value = false
                if (currentMediaId == metadata.id) currentMediaId = null
                return@replace
            }
            queueCursor.reset()
            client.queueLoad(
                queue.first,
                queue.second,
                MediaStatus.REPEAT_MODE_REPEAT_OFF,
                player.currentPosition,
                org.json.JSONObject(),
            ).setResultCallback { result ->
                // A rejected replacement leaves the receiver's previous queue active.
                // Release only this request's guard; a newer phone selection must survive.
                if (!result.status.isSuccess &&
                    currentMediaId == metadata.id &&
                    selectionGuard.cancel(metadata.id)
                ) {
                    currentMediaId = null
                    _castIsBuffering.value = false
                    Timber.w("Cast rejected queue load (%s)", result.status.statusCode)
                }
            }
            player.pause()
        }
    }

    fun play() {
        remoteMediaClient?.play()
    }
    
    fun pause() {
        remoteMediaClient?.pause()
    }
    
    fun seekTo(position: Long) {
        val seekOptions = MediaSeekOptions.Builder()
            .setPosition(position)
            .build()
        remoteMediaClient?.seek(seekOptions)
    }
    
    /**
     * Set the Cast device volume (0.0 to 1.0)
     */
    fun setVolume(volume: Float) {
        try {
            val clampedVolume = volume.coerceIn(0f, 1f)
            handoff.session?.volume = clampedVolume.toDouble()
            _castVolume.value = clampedVolume
            Timber.d("Set Cast volume to $clampedVolume")
        } catch (e: Exception) {
            Timber.e(e, "Failed to set Cast volume")
        }
    }
    
    /**
     * Try to navigate to a media item if it's already in the Cast queue
     * Returns true if successful, false if the item isn't in the queue
     */
    fun navigateToMediaIfInQueue(mediaId: String): Boolean {
        val client = remoteMediaClient ?: return false
        val mediaStatus = client.mediaStatus ?: return false
        val queueItems = mediaStatus.queueItems
        if (queueItems.isEmpty()) return false
        
        val targetIndex = queueItems.indexOfFirst { 
            it.media?.customData?.optString("mediaId") == mediaId 
        }
        
        if (targetIndex < 0) {
            Timber.d("Media $mediaId not found in Cast queue")
            return false
        }
        
        val currentItemId = mediaStatus.currentItemId
        val currentIndex = queueItems.indexOfFirst { it.itemId == currentItemId }
        
        selectionGuard.cancel()
        cancelQueueLoad()
        syncLocalPlayer(mediaId)
        if (targetIndex != currentIndex) {
            client.queueJumpToItem(queueItems[targetIndex].itemId, org.json.JSONObject())
        }
        return true
    }

    fun skipToNext() {
        val client = remoteMediaClient
        val mediaStatus = client?.mediaStatus
        if (mediaStatus != null && mediaStatus.queueItemCount > 0) {
            val currentItemId = mediaStatus.currentItemId
            val queueItems = mediaStatus.queueItems
            val currentIndex = queueItems.indexOfFirst { it.itemId == currentItemId }
            if (currentIndex >= 0 && currentIndex < queueItems.size - 1) {
                selectionGuard.cancel()
                cancelQueueLoad()
                queueCursor.reset(baseline = currentItemId)
                client.queueNext(org.json.JSONObject())
                musicService.player.pause()
                return
            }
        }
        
        val player = musicService.player
        if (player.hasNextMediaItem()) {
            player.pause()
            // The player listener forwards this seek to Cast.
            player.seekToNextMediaItem()
        }
    }
    
    fun skipToPrevious() {
        val client = remoteMediaClient
        val mediaStatus = client?.mediaStatus
        if (mediaStatus != null && mediaStatus.queueItemCount > 0) {
            val currentItemId = mediaStatus.currentItemId
            val queueItems = mediaStatus.queueItems
            val currentIndex = queueItems.indexOfFirst { it.itemId == currentItemId }
            if (currentIndex > 0) {
                selectionGuard.cancel()
                cancelQueueLoad()
                queueCursor.reset(baseline = currentItemId)
                client.queuePrev(org.json.JSONObject())
                musicService.player.pause()
                return
            }
        }
        
        val player = musicService.player
        if (player.hasPreviousMediaItem()) {
            player.pause()
            // The player listener forwards this seek to Cast.
            player.seekToPreviousMediaItem()
        }
    }
    
    private fun startPositionUpdates() {
        sessionScope?.launch {
            while (isActive && _isCasting.value) {
                remoteMediaClient?.let { client ->
                    _castPosition.value = client.approximateStreamPosition
                }
                delay(500)
            }
        }
    }
    
    fun release() {
        clearSession()
        sessionManager?.removeSessionManagerListener(sessionManagerListener, CastSession::class.java)
        sessionManager = null
    }
}
