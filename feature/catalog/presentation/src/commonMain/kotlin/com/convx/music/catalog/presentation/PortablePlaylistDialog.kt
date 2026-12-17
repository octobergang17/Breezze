package com.convx.music.catalog.presentation

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.convx.music.library.BreezzePlaylistCodec
import com.convx.music.library.PlaylistOrder
import com.convx.music.library.PlaylistRepository
import com.convx.music.library.PlaylistSummary
import com.convx.music.library.PortablePlaylistStore
import com.convx.music.library.PortablePlaylistImportResult
import com.convx.music.ui.ios.component.IosText
import com.convx.music.ui.ios.foundation.IosTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** Shared Convx-themed UI for metadata interchange. No external stream URLs are opened. */
@Composable
internal fun PortablePlaylistDialog(
    store: PortablePlaylistStore,
    repository: PlaylistRepository,
    onDismiss: () -> Unit,
    files: PortablePlaylistFileActions? = null,
) {
    val scope = rememberCoroutineScope()
    val rows by remember(repository) { repository.observePlaylists(PlaylistOrder.CREATED, true) }
        .collectAsState(initial = emptyList<PlaylistSummary>())
    var input by remember { mutableStateOf("") }
    var output by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<String?>(null) }
    fun runOperation(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        message = ""
        scope.launch {
            try { block() }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { message = "Unable to process playlist. Check the format, identities and size." }
            finally { busy = false }
        }
    }
    Dialog(onDismissRequest = { if (!busy) onDismiss() }) {
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp))
                .background(IosTheme.colors.secondarySystemBackground).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                IosText("Local playlists", style = IosTheme.typography.title2, color = IosTheme.colors.label)
                IosText("Done", color = IosTheme.colors.accent,
                    modifier = Modifier.clickable(enabled = !busy, onClick = onDismiss))
            }
            IosText("Paste Breezze JSPF or CSV metadata. All recording IDs must already exist in this device's library.",
                color = IosTheme.colors.secondaryLabel)
            if (files != null) {
                IosText("Open playlist file…", color = IosTheme.colors.accent,
                    modifier = Modifier.clickable(enabled = !busy) {
                        runOperation {
                            val raw = files.readMetadata() ?: return@runOperation
                            input = raw
                            message = "File loaded. Choose Import playlist to confirm."
                        }
                    }.padding(vertical = 6.dp))
            }
            BasicTextField(input, { if (it.length <= BreezzePlaylistCodec.MAX_BYTES) input = it },
                enabled = !busy, textStyle = TextStyle(color = IosTheme.colors.label),
                modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp, max = 110.dp)
                    .background(IosTheme.colors.tertiarySystemFill, RoundedCornerShape(12.dp)).padding(10.dp))
            IosText("Import playlist", color = IosTheme.colors.accent,
                modifier = Modifier.clickable(enabled = !busy && input.isNotBlank()) {
                    runOperation {
                        when (val result = store.importMetadata(input)) {
                            is PortablePlaylistImportResult.Imported -> {
                                selected = result.playlistId
                                input = ""
                                message = "Imported ${result.trackCount} recordings."
                            }
                            is PortablePlaylistImportResult.Unmatched ->
                                message = "${result.recordingIds.size} missing recordings. Nothing was imported."
                        }
                    }
                }.padding(vertical = 6.dp))
            LazyColumn(Modifier.heightIn(max = 150.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                items(rows.filter { it.isLocal }, key = { it.id }) { row ->
                    IosText("${row.name} · ${row.songCount} tracks",
                        color = if (selected == row.id) IosTheme.colors.accent else IosTheme.colors.label,
                        modifier = Modifier.fillMaxWidth().clickable(enabled = !busy) {
                            selected = row.id; output = ""
                        }.padding(6.dp))
                }
            }
            val selectedId = selected
            if (selectedId != null) {
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    for (csv in listOf(false, true)) {
                        IosText(if (csv) "Export CSV" else "Export JSPF", color = IosTheme.colors.accent,
                            modifier = Modifier.clickable(enabled = !busy) {
                                runOperation {
                                    output = ""
                                    output = store.exportPlaylist(selectedId, csv)
                                    message = if (files != null && files.saveMetadata(output, csv))
                                        "Playlist metadata saved."
                                    else "Select and copy the exported metadata."
                                }
                            }.padding(vertical = 6.dp))
                    }
                }
            }
            if (output.isNotEmpty()) {
                BasicTextField(output, {}, readOnly = true, textStyle = TextStyle(color = IosTheme.colors.label),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 60.dp, max = 100.dp)
                        .background(IosTheme.colors.tertiarySystemFill, RoundedCornerShape(12.dp)).padding(10.dp))
            }
            if (busy) IosText("Working…", color = IosTheme.colors.secondaryLabel)
            if (message.isNotEmpty()) IosText(message, color = IosTheme.colors.label)
        }
    }
}
