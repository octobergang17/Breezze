/**
 * Convx Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.convx.music.playback
import com.convx.music.models.toMediaMetadata
import timber.log.Timber

import android.content.Context
import android.os.Handler
import androidx.core.net.toUri
import androidx.media3.database.DatabaseProvider
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.exoplayer.offline.DefaultDownloadIndex
import androidx.media3.exoplayer.offline.DefaultDownloaderFactory
import androidx.media3.exoplayer.offline.Download
import androidx.media3.exoplayer.offline.DownloadManager
import androidx.media3.exoplayer.offline.DownloadNotificationHelper
import androidx.media3.exoplayer.offline.DownloadRequest
import androidx.media3.exoplayer.offline.DownloadService
import com.convx.music.R
import com.convx.music.db.MusicDatabase
import com.convx.music.db.entities.SongEntity
import com.convx.music.constants.AutoDownloadOnLikeKey
import com.convx.music.constants.UnmeteredDownloadsKey
import kotlinx.coroutines.isActive
import com.convx.music.constants.SaveDownloadsToMusicFolderKey
import com.convx.music.utils.get
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.DelicateCoroutinesApi
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Runnable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.first
import com.convx.music.utils.dataStore
import com.convx.storage.data.NetworkMusicRepository
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.LocalDateTime
import java.util.concurrent.Executor

@UnstableApi
class DownloadUtil(
    context: Context,
    val database: MusicDatabase,
    val databaseProvider: DatabaseProvider,
    val downloadCache: SimpleCache,
    private val lyricsHelper: com.convx.music.lyrics.LyricsHelper,
    private val networkRepository: NetworkMusicRepository,
) {
    private val autoDownloadRequests = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()
    private val appContext: Context = context

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val _downloads = MutableStateFlow<Map<String, Download>>(emptyMap())
    val downloads: kotlinx.coroutines.flow.StateFlow<Map<String, Download>> = _downloads
    private val downloadStateLock = Any()
    // Merge callbacks that arrive while the initial index is loading.
    private var initialIndexChanges: MutableMap<String, Download?>? = mutableMapOf()

    init {
        scope.launch {
            appContext.dataStore.data
                .map { it[AutoDownloadOnLikeKey] ?: false }
                .distinctUntilChanged()
                .collectLatest { enabled ->
                    if (!enabled) return@collectLatest

                    var known: Set<String>? = null
                    database.likedSongIds().collect { ids ->
                        val current = ids.toSet()
                        val previous = known
                        known = current
                        if (previous == null) return@collect

                        for (songId in current - previous) {
                            queueAutoDownload(songId)
                        }
                    }
                }
        }
    }

    fun onSongLiked(song: SongEntity) {
        if (song.liked) queueAutoDownload(song.id)
    }

    private fun queueAutoDownload(songId: String) {
        scope.launch {
            if (!appContext.dataStore.get(AutoDownloadOnLikeKey, false)) return@launch
            if (!canDownloadOwnedMedia(songId, songId)) return@launch
            if (!autoDownloadRequests.add(songId)) return@launch

            val existing = runCatching { downloadManager.downloadIndex.getDownload(songId) }.getOrNull()
            when (existing?.state) {
                Download.STATE_QUEUED,
                Download.STATE_DOWNLOADING,
                Download.STATE_COMPLETED,
                Download.STATE_RESTARTING -> {
                    autoDownloadRequests.remove(songId)
                    return@launch
                }
            }

            runCatching {
                val title = database.songTitle(songId).orEmpty()
                DownloadService.sendAddDownload(
                    appContext,
                    ExoDownloadService::class.java,
                    DownloadRequest.Builder(songId, songId.toUri())
                        .setCustomCacheKey(songId)
                        .setData(title.toByteArray())
                        .build(),
                    false,
                )
            }.onFailure {
                autoDownloadRequests.remove(songId)
                Timber.w("Auto-download on like failed (%s)", it.javaClass.simpleName)
            }
        }
    }

    private val dataSourceFactory = ResolvingDataSource.Factory(
        networkRepository.dataSourceFactory(DefaultDataSource.Factory(appContext)),
    ) { dataSpec ->
        val mediaId = dataSpec.key
        if (mediaId == null || !canDownloadOwnedMedia(mediaId, dataSpec.uri.toString())) {
            throw SecurityException(appContext.getString(R.string.offline_download_unavailable))
        }
        dataSpec
    }

    val downloadNotificationHelper =
        DownloadNotificationHelper(context, ExoDownloadService.CHANNEL_ID)

    private val downloadIndex = DefaultDownloadIndex(databaseProvider)

    @OptIn(DelicateCoroutinesApi::class)
    val downloadManager: DownloadManager =
        DownloadManager(
            context,
            downloadIndex,
            SharedKeyDownloaderFactory(
                DefaultDownloaderFactory(
                    CacheDataSource.Factory().setCache(downloadCache)
                        .setUpstreamDataSourceFactory(dataSourceFactory),
                    Executor(Runnable::run),
                ),
                downloadIndex,
                context.getString(R.string.offline_download_unavailable),
                isOwnedLibraryItem = { id -> database.getSongByIdBlocking(id)?.song?.isLocal == true },
            ),
        ).apply {
            // Fail closed until the persisted preference is read.
            setRequirements(downloadNetworkRequirements(unmeteredOnly = true))
            maxParallelDownloads = 3
            addListener(
                ExoDownloadService.TerminalStateNotificationHelper(
                    context,
                    downloadNotificationHelper,
                    ExoDownloadService.NOTIFICATION_ID + 1,
                )
            )
            addListener(
                object : DownloadManager.Listener {
                    override fun onDownloadChanged(
                        downloadManager: DownloadManager,
                        download: Download,
                        finalException: Exception?,
                    ) {
                        autoDownloadRequests.remove(download.request.id)
                        publishDownload(download.request.id, download)

                        if (download.state == Download.STATE_FAILED) {
                            Timber.e("Download failed (%d, %s)", download.failureReason, finalException?.javaClass?.simpleName)
                        }

                        // Legacy upgrade entries do not own the recording's downloaded flag.
                        if (download.request.id.endsWith(UPGRADE_SUFFIX)) return

                        val shared = download.request.storageKey() != download.request.id
                        when (download.state) {
                            Download.STATE_COMPLETED -> scope.launch {
                                database.updateDownloadedInfo(download.request.id, true, LocalDateTime.now())
                                if (shared) {
                                    shareFormat(download.request.id, download.request.storageKey())
                                    return@launch
                                }
                                registerDuplicate(download.request.id)
                                if (appContext.dataStore.get(SaveDownloadsToMusicFolderKey, true)) {
                                    exportToMusicFolder(download.request.id)
                                }
                            }
                            Download.STATE_FAILED,
                            Download.STATE_STOPPED,
                            Download.STATE_REMOVING -> scope.launch {
                                database.updateDownloadedInfo(download.request.id, false, null)
                            }
                        }
                    }

                    override fun onDownloadRemoved(downloadManager: DownloadManager, download: Download) {
                        DownloadDuplicates.unregister(download.request.id)
                        autoDownloadRequests.remove(download.request.id)
                        publishDownload(download.request.id, null)
                    }
                }
            )
        }

    init {
        val requirementsHandler = Handler(downloadManager.applicationLooper)
        scope.launch {
            appContext.dataStore.data
                .map { it[UnmeteredDownloadsKey] ?: true }
                .distinctUntilChanged()
                .collect { unmeteredOnly ->
                    requirementsHandler.post {
                        if (scope.isActive) downloadManager.setRequirements(downloadNetworkRequirements(unmeteredOnly))
                    }
                }
        }
        scope.launch(Dispatchers.IO) {
            val result = mutableMapOf<String, Download>()
            val cursor = downloadManager.downloadIndex.getDownloads()
            cursor.use { c ->
                while (c.moveToNext()) {
                    result[c.download.request.id] = c.download
                }
            }
            synchronized(downloadStateLock) {
                initialIndexChanges?.forEach { (id, download) ->
                    if (download == null) result.remove(id) else result[id] = download
                }
                initialIndexChanges = null
                _downloads.value = result
            }
            result.values
                .filter { it.state == Download.STATE_COMPLETED && it.request.storageKey() == it.request.id }
                .forEach { registerDuplicate(it.request.id) }
        }
    }

    /** The storage key a song plays from: its own id unless its download shares another song's file. */
    fun cacheKeyFor(songId: String): String = _downloads.value[songId]?.request?.storageKey() ?: songId

    private suspend fun registerDuplicate(songId: String) {
        val song = database.song(songId).first() ?: return
        DownloadDuplicates.register(songId, song.song.title, song.artists.firstOrNull()?.name, song.song.duration)
    }

    private suspend fun shareFormat(songId: String, ownerId: String) {
        database.format(ownerId).first()?.let { owner -> database.query { upsert(owner.copy(id = songId)) } }
    }

    private fun publishDownload(id: String, download: Download?) = synchronized(downloadStateLock) {
        initialIndexChanges?.set(id, download)
        _downloads.update { current ->
            if (download == null) current - id else current + (id to download)
        }
    }

    fun getDownload(songId: String): Flow<Download?> = downloads.map { it[songId] }.distinctUntilChanged()

    private suspend fun exportToMusicFolder(songId: String) {
        val song = database.song(songId).first() ?: return
        val format = database.format(songId).first()
        val lyrics = database.lyrics(songId).first()?.lyrics
            ?: optionalSidecar { lyricsHelper.getLyrics(song.toMediaMetadata()).lyrics }
        currentCoroutineContext().ensureActive()
        DownloadExporter.export(
            context = appContext,
            cache = downloadCache,
            pkg = DownloadExporter.Package(
                songId = songId,
                title = song.song.title,
                artist = song.artists.joinToString { it.name },
                album = song.album?.title,
                audioMimeType = format?.mimeType,
                lyrics = lyrics?.takeUnless { it == com.convx.music.db.entities.LyricsEntity.LYRICS_NOT_FOUND },
                coverUrl = song.song.thumbnailUrl,
            ),
        )
    }

    private suspend fun <T> optionalSidecar(fetch: suspend () -> T): T? = try {
        fetch()
    } catch (error: CancellationException) {
        throw error
    } catch (_: Exception) {
        null
    }

    fun release() {
        scope.cancel()
    }
}
