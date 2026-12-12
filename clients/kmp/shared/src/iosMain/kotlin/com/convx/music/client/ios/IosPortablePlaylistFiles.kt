@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package com.convx.music.client.ios

import com.convx.music.catalog.presentation.PortablePlaylistFileActions
import com.convx.music.library.BreezzePlaylistCodec
import kotlinx.cinterop.addressOf
import kotlinx.cinterop.reinterpret
import kotlinx.cinterop.usePinned
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.isActive
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import platform.Foundation.NSData
import platform.Foundation.NSFileCoordinator
import platform.Foundation.NSFileManager
import platform.Foundation.NSFileType
import platform.Foundation.NSFileTypeRegular
import platform.Foundation.NSInputStream
import platform.Foundation.NSTemporaryDirectory
import platform.Foundation.NSURL
import platform.Foundation.NSUUID
import platform.Foundation.dataWithBytes
import platform.Foundation.writeToFile
import platform.UIKit.UIDocumentPickerDelegateProtocol
import platform.UIKit.UIDocumentPickerViewController
import platform.UIKit.UIViewController
import platform.UniformTypeIdentifiers.UTType
import platform.UniformTypeIdentifiers.UTTypeCommaSeparatedText
import platform.UniformTypeIdentifiers.UTTypeData
import platform.UniformTypeIdentifiers.UTTypeJSON
import platform.UniformTypeIdentifiers.UTTypePlainText
import platform.darwin.NSObject
import kotlin.coroutines.resume

internal class IosPortablePlaylistFiles(
    private val presenter: UIViewController,
) : PortablePlaylistFileActions {
    // The document picker retains its delegate weakly.
    private var activeDelegate: PlaylistFilePickerDelegate? = null

    override suspend fun readMetadata(): String? {
        val url = pick {
            UIDocumentPickerViewController(
                forOpeningContentTypes = listOf(
                    UTTypeCommaSeparatedText,
                    UTType.typeWithFilenameExtension("jspf") ?: UTTypeData,
                    UTTypeJSON,
                    UTTypePlainText,
                ),
                asCopy = false,
            )
        } ?: return null
        return withContext(Dispatchers.Default) {
            require(url.isFileURL()) { "Select a regular playlist file" }
            val securityScope = url.startAccessingSecurityScopedResource()
            try {
                var metadata: Result<String>? = null
                NSFileCoordinator(filePresenter = null).coordinateReadingItemAtURL(url, 0uL, null) { readableUrl ->
                    metadata = runCatching { readBoundedPlaylist(requireNotNull(readableUrl)) }
                }
                checkNotNull(metadata) { "Could not open playlist" }.getOrThrow()
            } finally {
                if (securityScope) url.stopAccessingSecurityScopedResource()
            }
        }
    }

    override suspend fun saveMetadata(payload: String, csv: Boolean): Boolean {
        val bytes = payload.encodeToByteArray()
        require(bytes.size in 1..BreezzePlaylistCodec.MAX_BYTES) { "Playlist exceeds 1 MiB" }
        val directory = "${NSTemporaryDirectory()}/breezze-playlist-${NSUUID().UUIDString}"
        val name = if (csv) "playlist.csv" else "playlist.jspf"
        val path = "$directory/$name"
        val files = NSFileManager.defaultManager
        try {
            withContext(Dispatchers.Default) {
                check(
                    files.createDirectoryAtPath(directory, withIntermediateDirectories = false, attributes = null, error = null),
                )
                val data = bytes.usePinned { NSData.dataWithBytes(bytes = it.addressOf(0), length = bytes.size.toULong()) }
                check(data.writeToFile(path, atomically = true)) { "Could not prepare playlist export" }
            }
            return pick {
                UIDocumentPickerViewController(forExportingURLs = listOf(NSURL.fileURLWithPath(path)), asCopy = true)
            } != null
        } finally {
            withContext(NonCancellable + Dispatchers.Default) {
                if (files.fileExistsAtPath(directory)) files.removeItemAtPath(directory, error = null)
            }
        }
    }

    private suspend fun pick(createPicker: () -> UIDocumentPickerViewController): NSURL? =
        withContext(Dispatchers.Main.immediate) {
            check(activeDelegate == null) { "A playlist picker is already open" }
            var host = presenter
            while (host.presentedViewController != null) {
                host = requireNotNull(host.presentedViewController)
            }
            check(host.viewIfLoaded?.window != null) { "Could not present the playlist picker" }
            val picker = createPicker()
            try {
                suspendCancellableCoroutine { result ->
                    val delegate = PlaylistFilePickerDelegate { url ->
                        if (result.isActive) result.resume(url)
                    }
                    activeDelegate = delegate
                    picker.delegate = delegate
                    host.presentViewController(picker, animated = true, completion = null)
                }
            } finally {
                picker.delegate = null
                activeDelegate = null
                if (!currentCoroutineContext().isActive && picker.presentingViewController != null) {
                    picker.dismissViewControllerAnimated(true, completion = null)
                }
            }
        }
}

private class PlaylistFilePickerDelegate(
    private val selected: (NSURL?) -> Unit,
) : NSObject(), UIDocumentPickerDelegateProtocol {
    override fun documentPicker(controller: UIDocumentPickerViewController, didPickDocumentsAtURLs: List<*>) {
        selected(didPickDocumentsAtURLs.firstOrNull() as? NSURL)
    }

    override fun documentPickerWasCancelled(controller: UIDocumentPickerViewController) {
        selected(null)
    }
}

private fun readBoundedPlaylist(url: NSURL): String {
    val path = requireNotNull(url.path)
    val attributes = NSFileManager.defaultManager.attributesOfItemAtPath(path, error = null)
    require(attributes?.get(NSFileType) == NSFileTypeRegular) { "Select a regular playlist file" }
    val input = NSInputStream(uRL = url)
    input.open()
    try {
        val bytes = ByteArray(BreezzePlaylistCodec.MAX_BYTES + 1)
        var count = 0
        bytes.usePinned { buffer ->
            while (count < bytes.size) {
                val read = input.read(buffer.addressOf(count).reinterpret(), (bytes.size - count).toULong())
                check(read >= 0) { "Could not read playlist" }
                if (read == 0L) break
                count += read.toInt()
            }
        }
        require(count in 1..BreezzePlaylistCodec.MAX_BYTES) { "Playlist file is empty or exceeds 1 MiB" }
        return bytes.decodeToString(endIndex = count, throwOnInvalidSequence = true)
    } finally {
        input.close()
    }
}
