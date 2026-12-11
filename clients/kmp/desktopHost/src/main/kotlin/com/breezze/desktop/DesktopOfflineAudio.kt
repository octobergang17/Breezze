package com.breezze.desktop

import com.convx.music.playback.PlaybackAudioStream
import com.convx.music.playback.PlaybackRequestTrack
import java.net.URI
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.util.UUID
import java.security.MessageDigest

/** An opt-in, app-owned offline library for user-selected audio files only. */
internal class DesktopOfflineAudio(
    private val root: Path,
    private val usableBytes: (Path) -> Long = { Files.getFileStore(it).usableSpace },
) {
    private val lock = Any()
    private fun directory(): Path {
        Files.createDirectories(root)
        require(!Files.isSymbolicLink(root))
        return root.toRealPath()
    }

    fun importFile(source: Path): PlaybackRequestTrack = synchronized(lock) {
        val base = directory()
        val path = source.toRealPath()
        require(Files.isRegularFile(path) && Files.isReadable(path))
        val name = path.fileName.toString()
        require(mime(name) != null) { "Unsupported audio format" }
        val expectedSize = Files.size(path)
        require(expectedSize > 0L) { "Audio file is empty" }
        // Capture a bounded-memory content fingerprint before the free-space check
        // or copy. Size alone cannot detect a same-length rewrite.
        val expectedDigest = fingerprint(path)
        require(Files.size(path) == expectedSize) { "Audio file changed during import" }
        // Identical content with the same display filename is the same local import.
        // Compare bytes, not just size/name, and do this before checking free space:
        // reusing an existing copy does not allocate additional media storage.
        val existing = records(base).firstOrNull { (_, file) ->
            file.fileName.toString() == name && Files.size(file) == expectedSize &&
                fingerprint(file).contentEquals(expectedDigest) && Files.mismatch(path, file) == -1L
        }
        if (existing != null) {
            require(Files.size(path) == expectedSize) { "Audio file changed during import" }
            return@synchronized track(existing.first, name)
        }
        require(expectedSize <= usableBytes(base)) { "Not enough free device storage" }
        val id = UUID.randomUUID().toString()
        val temporary = Files.createTempDirectory(base, ".import-")
        val copy = temporary.resolve(name)
        try {
            Files.newInputStream(path).use { input ->
                Files.newOutputStream(copy).use { output ->
                    val buffer = ByteArray(64 * 1024)
                    var total = 0L
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        // Reject a changing source instead of publishing an incomplete or
                        // inconsistent copy. There is no application-level storage quota.
                        require(count.toLong() <= expectedSize - total) { "Audio file changed during import" }
                        output.write(buffer, 0, count)
                        total += count
                    }
                    require(total == expectedSize && Files.size(path) == expectedSize) { "Audio file changed during import" }
                }
            }
            // Verify the staged bytes, not merely the number written. The source
            // must still agree with the snapshot when the copy is published.
            require(fingerprint(copy).contentEquals(expectedDigest) && Files.mismatch(path, copy) == -1L) {
                "Audio file changed during import or copy verification failed"
            }
            try {
                Files.move(temporary, base.resolve(id), StandardCopyOption.ATOMIC_MOVE)
            } catch (_: java.nio.file.AtomicMoveNotSupportedException) {
                Files.move(temporary, base.resolve(id))
            }
            track(id, name)
        } finally {
            Files.deleteIfExists(copy)
            Files.deleteIfExists(temporary)
        }
    }

    fun list(): List<PlaybackRequestTrack> = synchronized(lock) {
        records(directory()).map { (id, file) -> track(id, file.fileName.toString()) }
            .sortedBy { it.title.lowercase() }
    }

    fun resolve(request: PlaybackRequestTrack): PlaybackAudioStream? = synchronized(lock) {
        if (request.providerId != PROVIDER_ID || !validId(request.id)) return@synchronized null
        val file = record(directory(), request.id) ?: return@synchronized null
        PlaybackAudioStream(file.toUri().toASCIIString(), requireNotNull(mime(file.fileName.toString())), null, 0)
    }

    fun permits(request: PlaybackRequestTrack, uri: URI): Boolean =
        resolve(request)?.url == uri.toASCIIString()

    fun remove(id: String): Boolean = synchronized(lock) {
        if (!validId(id)) return@synchronized false
        val base = directory()
        val file = record(base, id) ?: return@synchronized false
        Files.delete(file)
        Files.delete(base.resolve(id))
        true
    }

    private fun records(base: Path): List<Pair<String, Path>> =
        Files.list(base).use { entries ->
            entries.map { it.fileName.toString() }.filter { validId(it) }
                .map { id -> id to record(base, id) }
                .filter { it.second != null }.map { it.first to requireNotNull(it.second) }.toList()
        }

    private fun record(base: Path, id: String): Path? {
        if (!validId(id)) return null
        val folder = base.resolve(id)
        if (!Files.isDirectory(folder, NOFOLLOW_LINKS) || folder.toRealPath() != folder) return null
        return Files.list(folder).use { files ->
            val entries = files.limit(2).toList()
            val file = entries.singleOrNull() ?: return@use null
            file.takeIf {
                Files.isRegularFile(it, NOFOLLOW_LINKS) && Files.isReadable(it) &&
                    it.toRealPath() == it && mime(it.fileName.toString()) != null
            }
        }
    }

    private fun fingerprint(path: Path): ByteArray {
        val digest = MessageDigest.getInstance("SHA-256")
        Files.newInputStream(path).use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest()
    }

    private fun track(id: String, name: String) = PlaybackRequestTrack(PROVIDER_ID, id, name, emptyList())

    private fun validId(id: String): Boolean = runCatching { UUID.fromString(id).toString() == id }.getOrDefault(false)

    private fun mime(name: String): String? = when (name.substringAfterLast('.').lowercase()) {
        "mp3" -> "audio/mpeg"
        "wav" -> "audio/wav"
        "aif", "aiff" -> "audio/aiff"
        "m4a" -> "audio/mp4"
        else -> null
    }

    companion object {
        const val PROVIDER_ID = "breezze_offline_audio"
    }
}
