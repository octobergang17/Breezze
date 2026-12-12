@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)
package com.convx.music.client.ios

import com.convx.music.playback.AudioStreamResolver
import com.convx.music.playback.PlaybackAudioStream
import com.convx.music.playback.PlaybackRequestTrack
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import platform.Foundation.*

/** User-selected, app-owned offline copies. No catalog stream is downloaded here. */
internal class IosOfflineAudio(private val root: String) {
    private val lock = Mutex()
    private val files = NSFileManager.defaultManager

    private fun directory() {
        if (!files.fileExistsAtPath(root)) {
            check(files.createDirectoryAtPath(root, withIntermediateDirectories = true, attributes = null, error = null))
        }
        check(attributes(root)?.get(NSFileType) == NSFileTypeDirectory)
    }

    private fun attributes(path: String) = files.attributesOfItemAtPath(path, error = null)
    private fun children(path: String) = files.contentsOfDirectoryAtPath(path, error = null)
        ?.filterIsInstance<String>().orEmpty()
    private fun validId(id: String) = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}").matches(id)
    private fun mime(name: String) = when (name.substringAfterLast('.').lowercase()) {
        "mp3" -> "audio/mpeg"
        "wav" -> "audio/wav"
        "m4a", "aac" -> "audio/mp4"
        "aif", "aiff" -> "audio/aiff"
        "mp4", "m4v" -> "video/mp4"
        "mov" -> "video/quicktime"
        else -> null
    }
    private fun provider(mimeType: String) =
        if (mimeType.startsWith("video/")) VIDEO_PROVIDER_ID else PROVIDER_ID

    private fun track(id: String, name: String) =
        PlaybackRequestTrack(provider(requireNotNull(mime(name))), id, name, emptyList())

    private fun record(id: String): String? {
        if (!validId(id)) return null
        val folder = "$root/$id"
        if (attributes(folder)?.get(NSFileType) != NSFileTypeDirectory) return null
        val name = children(folder).singleOrNull() ?: return null
        val path = "$folder/$name"
        return path.takeIf { mime(name) != null && attributes(path)?.get(NSFileType) == NSFileTypeRegular }
    }

    suspend fun importFile(url: NSURL): PlaybackRequestTrack = withContext(Dispatchers.Default) {
        lock.withLock {
            directory()
            require(url.isFileURL())
            val path = requireNotNull(url.path)
            val name = requireNotNull(url.lastPathComponent)
            require(name.isNotBlank() && name != "." && name != ".." && '/' !in name && mime(name) != null)
            val source = attributes(path)
            require(source?.get(NSFileType) == NSFileTypeRegular)
            val size = (source?.get(NSFileSize) as? NSNumber)?.longLongValue ?: 0L
            require(size > 0L) { "Media file is empty" }
            val free = (files.attributesOfFileSystemForPath(root, error = null)?.get(NSFileSystemFreeSize) as? NSNumber)?.longLongValue
            require(free == null || size <= free) { "Not enough device storage" }
            val id = NSUUID().UUIDString.lowercase()
            val temporary = "$root/.import-$id"
            check(files.createDirectoryAtPath(temporary, withIntermediateDirectories = false, attributes = null, error = null))
            try {
                check(files.copyItemAtPath(path, toPath = "$temporary/$name", error = null)) { "Media copy failed" }
                val copied = attributes("$temporary/$name")
                check(copied?.get(NSFileType) == NSFileTypeRegular)
                val copiedSize = (copied?.get(NSFileSize) as? NSNumber)?.longLongValue
                val currentSize = (attributes(path)?.get(NSFileSize) as? NSNumber)?.longLongValue
                require(copiedSize == size && currentSize == size) { "Media file changed during import" }
                check(files.moveItemAtPath(temporary, toPath = "$root/$id", error = null)) { "Could not publish offline media" }
                track(id, name)
            } finally {
                if (files.fileExistsAtPath(temporary)) files.removeItemAtPath(temporary, error = null)
            }
        }
    }

    suspend fun list(): List<PlaybackRequestTrack> = withContext(Dispatchers.Default) {
        lock.withLock {
            directory()
            children(root).mapNotNull { id -> record(id)?.let { track(id, it.substringAfterLast('/')) } }
                .sortedBy { it.title.lowercase() }
        }
    }

    suspend fun remove(id: String): Boolean = withContext(Dispatchers.Default) {
        lock.withLock {
            directory()
            if (record(id) == null) false else files.removeItemAtPath("$root/$id", error = null)
        }
    }

    suspend fun resolve(request: PlaybackRequestTrack): PlaybackAudioStream? = withContext(Dispatchers.Default) {
        lock.withLock {
            if (!supportsProvider(request.providerId)) return@withLock null
            directory()
            val path = record(request.id) ?: return@withLock null
            val mimeType = requireNotNull(mime(path))
            if (request.providerId != provider(mimeType)) return@withLock null
            PlaybackAudioStream(NSURL.fileURLWithPath(path).absoluteString.orEmpty(), mimeType, null, 0)
        }
    }

    companion object {
        const val PROVIDER_ID = "breezze_ios_offline_audio"
        const val VIDEO_PROVIDER_ID = "breezze_ios_offline_video"

        fun supportsProvider(id: String) = id == PROVIDER_ID || id == VIDEO_PROVIDER_ID
    }
}

/** Only the managed offline provider can supply a file URL. */
internal class IosOfflineResolver(
    private val offline: IosOfflineAudio,
    private val upstream: AudioStreamResolver,
) : AudioStreamResolver {
    override suspend fun resolveAfterFailure(track: PlaybackRequestTrack, failed: PlaybackAudioStream): Result<PlaybackAudioStream> =
        try {
            require(!IosOfflineAudio.supportsProvider(track.providerId)) { "Offline files cannot use remote failover" }
            Result.success(requireRemote(upstream.resolveAfterFailure(track, failed).getOrThrow()))
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            Result.failure(failure)
        }

    private fun requireRemote(stream: PlaybackAudioStream): PlaybackAudioStream {
        val url = NSURL.URLWithString(stream.url)
        require(url?.scheme?.lowercase() == "https" && !url.host.isNullOrBlank() && url.user == null)
        return stream
    }

    override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> {
        return try {
            if (IosOfflineAudio.supportsProvider(track.providerId)) {
                Result.success(offline.resolve(track) ?: error("Offline media missing"))
            } else {
                Result.success(requireRemote(upstream.resolve(track).getOrThrow()))
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            Result.failure(failure)
        }
    }
}
