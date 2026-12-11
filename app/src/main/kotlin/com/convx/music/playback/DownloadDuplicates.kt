package com.convx.music.playback

import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.offline.Download
import androidx.media3.exoplayer.offline.DownloadRequest
import androidx.media3.exoplayer.offline.Downloader
import androidx.media3.exoplayer.offline.DownloaderFactory
import androidx.media3.exoplayer.offline.WritableDownloadIndex
import java.text.Normalizer
import java.util.Locale
import kotlin.math.abs

/** Conservative metadata candidates for sharing completed download bytes. */
object DownloadDuplicates {
    private const val DURATION_TOLERANCE_SECONDS = 2
    private data class Identity(val title: String, val artist: String)
    private val lock = Any()
    private val byIdentity = mutableMapOf<Identity, MutableMap<String, Int>>()
    private val identityById = mutableMapOf<String, Identity>()

    fun register(id: String, title: String, artist: String?, durationSeconds: Int) {
        synchronized(lock) {
            // A metadata refresh must not leave this id indexed under its old title.
            removeLocked(id)
            if (id.isBlank() || durationSeconds <= 0) return
            val identity = identity(title, artist) ?: return
            byIdentity.getOrPut(identity) { mutableMapOf() }[id] = durationSeconds
            identityById[id] = identity
        }
    }

    fun unregister(id: String) = synchronized(lock) { removeLocked(id) }

    private fun removeLocked(id: String) {
        val identity = identityById.remove(id) ?: return
        val entries = byIdentity[identity] ?: return
        entries.remove(id)
        if (entries.isEmpty()) byIdentity.remove(identity)
    }

    /** Only a unique, eligible owner with complete matching metadata may be reused. */
    fun ownerOf(
        id: String,
        title: String,
        artist: String?,
        durationSeconds: Int,
        eligible: (String) -> Boolean = { true },
    ): String? = synchronized(lock) {
        if (id.isBlank() || durationSeconds <= 0) return@synchronized null
        val entries = byIdentity[identity(title, artist) ?: return@synchronized null] ?: return@synchronized null
        entries.entries.filter { (candidate, duration) ->
            candidate != id && abs(duration.toLong() - durationSeconds.toLong()) <= DURATION_TOLERANCE_SECONDS &&
                eligible(candidate)
        }.singleOrNull()?.key
    }

    private fun identity(title: String, artist: String?): Identity? {
        val name = normalize(title)
        val by = normalize(artist.orEmpty())
        return if (name.none(Char::isLetterOrDigit) || by.none(Char::isLetterOrDigit)) null else Identity(name, by)
    }

    // Preserve version markers, featured credits, punctuation and accents: these
    // can distinguish recordings or artists that happen to have similar names.
    private fun normalize(value: String): String = Normalizer.normalize(value, Normalizer.Form.NFC)
        .lowercase(Locale.ROOT)
        .replace(Regex("\\s+"), " ")
        .trim()
}

/** The key a download's bytes live under; differs from its id when it shares another song's file. */
internal fun DownloadRequest.storageKey(): String = customCacheKey ?: id

internal fun DownloadRequest.hasOfflineAuthorization(): Boolean =
    canDownloadOwnedMedia(id, uri.toString(), storageKey())

/**
 * Lets a download that shares another song's bytes finish without fetching, and keeps the shared
 * bytes until the last download that points at them is removed.
 */
@UnstableApi
internal class SharedKeyDownloaderFactory(
    private val delegate: DownloaderFactory,
    private val index: WritableDownloadIndex,
    private val deniedMessage: String,
    private val isOwnedLibraryItem: (String) -> Boolean,
) : DownloaderFactory {
    override fun createDownloader(request: DownloadRequest): Downloader {
        val inner = delegate.createDownloader(request)
        return object : Downloader by inner {
            override fun download(progressListener: Downloader.ProgressListener?) {
                if (!request.hasOfflineAuthorization() || !isOwnedLibraryItem(request.id)) {
                    throw SecurityException(deniedMessage)
                }
                inner.download(progressListener)
            }

            override fun remove() {
                val key = request.storageKey()
                val stillShared = index.getDownloads().use { cursor ->
                    var found = false
                    while (!found && cursor.moveToNext()) {
                        val other = cursor.download
                        found = other.request.id != request.id &&
                            other.request.storageKey() == key &&
                            other.state != Download.STATE_REMOVING
                    }
                    found
                }
                if (!stillShared) inner.remove()
            }
        }
    }
}
