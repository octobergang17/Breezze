@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)
package com.convx.music.client.ios

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.uikit.LocalUIViewController
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.convx.music.playback.PlaybackRequestTrack
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import platform.Foundation.NSURL
import platform.UIKit.UIDocumentPickerViewController
import platform.UIKit.UIDocumentPickerDelegateProtocol
import platform.UniformTypeIdentifiers.UTTypeAudio
import platform.UniformTypeIdentifiers.UTTypeMovie
import platform.darwin.NSObject

private class OfflineMediaPickerDelegate(
    private val selected: (NSURL?) -> Unit,
) : NSObject(), UIDocumentPickerDelegateProtocol {
    override fun documentPicker(controller: UIDocumentPickerViewController, didPickDocumentsAtURLs: List<*>) {
        selected(didPickDocumentsAtURLs.firstOrNull() as? NSURL)
    }
    override fun documentPickerWasCancelled(controller: UIDocumentPickerViewController) {
        selected(null)
    }
}

@Composable
internal fun IosOfflineDialog(
    store: IosOfflineAudio,
    activeTrackId: String?,
    onPlay: (PlaybackRequestTrack) -> Unit,
    onDismiss: () -> Unit,
) {
    val parent = LocalUIViewController.current
    val scope = rememberCoroutineScope()
    var tracks by remember { mutableStateOf(emptyList<PlaybackRequestTrack>()) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    var delegate by remember { mutableStateOf<OfflineMediaPickerDelegate?>(null) }
    var confirmRemove by remember { mutableStateOf<PlaybackRequestTrack?>(null) }
    fun runOperation(block: suspend () -> Unit) {
        busy = true
        scope.launch {
            try { block(); tracks = store.list() }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { message = "Operation failed. Check the media file and available device storage." }
            finally { busy = false }
        }
    }
    LaunchedEffect(store) { runOperation {} }
    Dialog(onDismissRequest = { if (!busy) onDismiss() }) {
        Column(Modifier.fillMaxWidth().background(Color(0xFF151515)).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                OfflineText("Offline media")
                OfflineText("Done", Modifier.clickable(enabled = !busy, onClick = onDismiss))
            }
            OfflineText("Save your own audio or video files. No fixed storage quota.")
            OfflineText("Import from Files…", Modifier.clickable(enabled = !busy) {
                busy = true
                val picker = UIDocumentPickerViewController(
                    forOpeningContentTypes = listOf(UTTypeAudio, UTTypeMovie),
                    asCopy = false,
                )
                val retained = OfflineMediaPickerDelegate { url ->
                    delegate = null
                    if (url == null) busy = false
                    else runOperation {
                        val granted = url.startAccessingSecurityScopedResource()
                        try { store.importFile(url); message = "Media saved for offline playback." }
                        finally { if (granted) url.stopAccessingSecurityScopedResource() }
                    }
                }
                delegate = retained
                picker.delegate = retained
                var presenter = parent
                while (presenter.presentedViewController != null) {
                    presenter = requireNotNull(presenter.presentedViewController)
                }
                presenter.presentViewController(picker, animated = true, completion = null)
            }.padding(8.dp))
            LazyColumn(Modifier.heightIn(max = 320.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(tracks, key = { it.id }) { track ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        OfflineText(track.title, Modifier.weight(1f).clickable(enabled = !busy) {
                            onPlay(track); onDismiss()
                        }.padding(6.dp))
                        OfflineText("Remove", Modifier.clickable(enabled = !busy && track.id != activeTrackId) {
                            confirmRemove = track
                        }.padding(6.dp))
                    }
                }
            }
            confirmRemove?.let { track ->
                OfflineText("Remove offline copy of ${track.title}? Original file is untouched.")
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    OfflineText("Cancel", Modifier.clickable { confirmRemove = null })
                    OfflineText("Confirm", Modifier.clickable(enabled = !busy && track.id != activeTrackId) {
                        confirmRemove = null
                        runOperation { check(store.remove(track.id)); message = "Offline copy removed." }
                    })
                }
            }
            if (busy) OfflineText("Working…")
            if (message.isNotEmpty()) OfflineText(message)
        }
    }
}

@Composable
private fun OfflineText(text: String, modifier: Modifier = Modifier) {
    BasicText(text, modifier, style = TextStyle(color = Color.White))
}
