package com.convx.music.playback

import com.convx.storage.domain.NetworkMediaUri
import java.net.URI

/** Cache key suffix for a quality-upgrade copy of a download. */
const val UPGRADE_SUFFIX = "#hq"

/** Checks the requested source and storage identity before the library ownership check. */
internal fun canDownloadOwnedMedia(mediaId: String, source: String, storageKey: String = mediaId): Boolean {
    if (source != mediaId || storageKey != mediaId || mediaId.endsWith(UPGRADE_SUFFIX)) return false
    if (source.startsWith("/storage/") || source.startsWith("/sdcard/")) return isSharedStorageFile(source)

    val uri = runCatching { URI(source) }.getOrNull() ?: return false
    return when (uri.scheme) {
        "content" -> !uri.authority.isNullOrBlank() && !uri.path.isNullOrBlank() && uri.fragment == null
        "file" -> uri.authority == null && uri.rawQuery == null && uri.fragment == null &&
            uri.path?.let(::isSharedStorageFile) == true
        NetworkMediaUri.Scheme -> NetworkMediaUri.parse(source)?.path?.isNotBlank() == true
        else -> false
    }
}

private fun isSharedStorageFile(path: String): Boolean =
    (path.startsWith("/storage/") || path.startsWith("/sdcard/")) &&
        path.substringAfterLast('/').isNotBlank() && path.split('/').none { it == ".." }
