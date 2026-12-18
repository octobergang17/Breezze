package com.breezze.desktop

import androidx.compose.runtime.*
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.ui.Modifier
import androidx.compose.ui.awt.SwingPanel
import androidx.compose.ui.unit.dp
import javafx.embed.swing.JFXPanel
import androidx.compose.ui.window.MenuBar
import java.awt.FileDialog
import androidx.compose.ui.window.application
import androidx.room.Room
import com.convx.music.account.SecureSessionStore
import com.convx.music.account.presentation.MusicAccountStateHolder
import com.convx.music.playback.data.PlaybackSettingsDatabase
import com.convx.music.playback.data.RoomPlaybackCheckpointRepository
import com.convx.music.playback.data.buildPlaybackSettingsDatabase
import com.convx.music.account.presentation.musicAccountPresentationModule
import com.convx.music.catalog.presentation.ConvxMusicClientShell
import com.convx.music.catalog.presentation.MusicBrowserScreen
import com.convx.music.catalog.presentation.catalogPresentationModule
import com.convx.music.library.libraryCoreModule
import com.convx.music.library.data.libraryDataModule
import com.convx.music.playback.AudioStreamResolver
import com.convx.music.modules.DesktopModuleStore
import com.convx.music.modules.ModuleEnvironment
import com.convx.music.modules.ModuleAudioStreamResolver
import com.convx.music.modules.ModulesScreen
import com.convx.music.playback.PlaybackSettingsRepository
import com.convx.music.playback.presentation.PlaybackSleepTimerSheet
import kotlinx.coroutines.launch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.CancellationException
import com.convx.music.playback.data.playbackDataModule
import com.convx.music.playback.presentation.playbackPresentationModule
import com.music.innertube.innertubeDataModule
import org.koin.compose.KoinApplication
import org.koin.compose.koinInject
import org.koin.dsl.module

fun main() {
    val mediaStartup = DesktopMediaStartup()
    try {
        application(exitProcessOnExit = false) {
            var closeWindow by remember { mutableStateOf<() -> Unit>({ exitApplication() }) }
            DesktopLaunchWindow(mediaStartup, onCloseRequest = { closeWindow() }) { storage ->
                val directory = storage.directory
                val offlineAudio = remember(directory) { DesktopOfflineAudio(directory.resolve("offline-audio")) }
                val moduleEnvironment = remember(directory) { ModuleEnvironment(DesktopModuleStore(directory.resolve("modules.json"))) }
                DisposableEffect(moduleEnvironment) { onDispose { moduleEnvironment.close() } }
                val sessionModule = remember(directory) {
                    module {
                        single<SecureSessionStore> { DesktopSecureSessionStore(directory) }
                    }
                }
                KoinApplication(application = {
                    modules(libraryDataModule(storage.library), playbackDataModule(storage.settings), libraryCoreModule,
                        playbackPresentationModule(), sessionModule, innertubeDataModule {
                            ModuleAudioStreamResolver(moduleEnvironment.repository, it, com.convx.music.playback.NativeAudioCapabilities::desktop)
                        },
                        musicAccountPresentationModule, catalogPresentationModule)
                }) {
                    val accountHolder = koinInject<MusicAccountStateHolder>()
                    val account by accountHolder.state.collectAsState()
                    DisposableEffect(accountHolder) { onDispose(accountHolder::close) }
                    // A stored identity is applied before the provider validates it. Do not
                    // start guest Home requests or load a queue during that interval.
                    if (account.isRestoring) {
                        ConvxMusicClientShell(
                            accountSubtitle = "Restoring account",
                            accountActionLabel = account.desktopActionLabel,
                            accountActionEnabled = false,
                            onAccountAction = {},
                        ) {}
                        return@KoinApplication
                    }
                    val signedInAccount = account.desktopAccount
                    val resolver = koinInject<AudioStreamResolver>()
                    val preferences = koinInject<PlaybackSettingsRepository>()
                    val portableStore = koinInject<com.convx.music.library.PortablePlaylistStore>()
                    val portableRepository = koinInject<com.convx.music.library.PlaylistRepository>()
                    val portableFiles = remember(window) { DesktopPlaylistFiles(window) }
                    val guestCheckpoints = koinInject<com.convx.music.playback.PlaybackCheckpointRepository>()
                    val queueDatabase = remember(directory, signedInAccount) {
                        signedInAccount?.desktopQueueFileName()?.let { name ->
                            buildPlaybackSettingsDatabase(
                                Room.databaseBuilder<PlaybackSettingsDatabase>(directory.resolve(name).toString()),
                            )
                        }
                    }
                    DisposableEffect(queueDatabase) { onDispose { queueDatabase?.close() } }
                    val playback = remember(resolver, preferences, guestCheckpoints, signedInAccount, queueDatabase) {
                        val checkpoints = if (signedInAccount == null) guestCheckpoints
                            else queueDatabase?.let { RoomPlaybackCheckpointRepository(it.playbackCheckpointDao()) }
                        DesktopPlaybackTransport(resolver, preferences, checkpoints, offlineAudio)
                    }
                    val timerState by playback.sleepTimer.state.collectAsState()
                    val currentPlayback by playback.playbackSnapshot.collectAsState()
                    val currentSettings by preferences.observeSettings().collectAsState(initial = com.convx.music.playback.PlaybackSettings())
                    val uiScope = rememberCoroutineScope()
                    var showSleepTimer by remember(playback) { mutableStateOf(false) }
                    var showModules by remember { mutableStateOf(false) }
                    var offlineTracks by remember { mutableStateOf(emptyList<com.convx.music.playback.PlaybackRequestTrack>()) }
                    var offlineBusy by remember { mutableStateOf(false) }
                    var offlineMessage by remember { mutableStateOf<String?>(null) }
                    LaunchedEffect(offlineAudio) {
                        try { offlineTracks = withContext(Dispatchers.IO) { offlineAudio.list() } }
                        catch (cancelled: CancellationException) { throw cancelled }
                        catch (_: Exception) { offlineMessage = "Could not read offline library." }
                    }
                    var closing by remember { mutableStateOf(false) }
                    SideEffect {
                        closeWindow = {
                            if (!closing) {
                                closing = true
                                playback.pause()
                                uiScope.launch {
                                    try { playback.flushCheckpoint() }
                                    catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
                                    catch (_: Exception) { /* Do not prevent exiting on disk failure. */ }
                                    finally { exitApplication() }
                                }
                            }
                        }
                    }
                    DisposableEffect(playback) { onDispose { playback.release() } }
                    MenuBar {
                        Menu("Offline") {
                            Item("Import audio for offline listening…", enabled = !offlineBusy, onClick = {
                                val dialog = FileDialog(window, "Copy your audio into Breezze offline library", FileDialog.LOAD)
                                val selected = try {
                                    dialog.isVisible = true
                                    dialog.files.firstOrNull()?.toPath()
                                } finally { dialog.dispose() }
                                if (selected != null) {
                                    offlineBusy = true
                                    offlineMessage = "Importing offline audio…"
                                    uiScope.launch {
                                        try {
                                            offlineTracks = withContext(Dispatchers.IO) {
                                                offlineAudio.importFile(selected)
                                                offlineAudio.list()
                                            }
                                            offlineMessage = "Audio saved for offline listening."
                                        } catch (cancelled: CancellationException) { throw cancelled }
                                        catch (_: Exception) { offlineMessage = "Import failed. Check file format and available device storage." }
                                        finally { offlineBusy = false }
                                    }
                                }
                            })
                            Menu("Play saved audio", enabled = offlineTracks.isNotEmpty() && !offlineBusy) {
                                for (track in offlineTracks) {
                                    Item(track.title, onClick = { playback.playTrack(track) })
                                }
                            }
                            Menu("Remove offline copy", enabled = offlineTracks.isNotEmpty() && !offlineBusy) {
                                for (track in offlineTracks) {
                                    Item(track.title, enabled = currentPlayback.track?.id != track.id, onClick = {
                                        val confirmed = javax.swing.JOptionPane.showConfirmDialog(
                                            window, "Remove the Breezze offline copy of ${track.title}? Your original file is untouched.",
                                            "Remove offline audio", javax.swing.JOptionPane.YES_NO_OPTION,
                                        ) == javax.swing.JOptionPane.YES_OPTION
                                        if (confirmed) {
                                            offlineBusy = true
                                            uiScope.launch {
                                                try {
                                                    offlineTracks = withContext(Dispatchers.IO) {
                                                        offlineAudio.remove(track.id)
                                                        offlineAudio.list()
                                                    }
                                                    offlineMessage = "Offline copy removed."
                                                } catch (cancelled: CancellationException) { throw cancelled }
                                                catch (_: Exception) { offlineMessage = "Could not remove offline copy." }
                                                finally { offlineBusy = false }
                                            }
                                        }
                                    })
                                }
                            }
                        }
                        Menu("Sources") {
                            Item("Manage modules…", onClick = { showModules = true })
                        }
                        if (storage.systemAllowsMotion) {
                            Menu("Appearance") {
                                CheckboxItem("Reduce launch motion", currentSettings.reducedMotion, onCheckedChange = { enabled ->
                                    uiScope.launch {
                                        try {
                                            preferences.updateSettings { it.copy(reducedMotion = enabled) }
                                        } catch (cancelled: CancellationException) {
                                            throw cancelled
                                        } catch (_: Exception) {
                                            offlineMessage = "Could not save the launch motion preference."
                                        }
                                    }
                                })
                            }
                        }
                        Menu("Playback") {
                            Item("Sleep timer…", onClick = { showSleepTimer = true })
                            Menu("Catalog audio quality") {
                                for ((quality, label) in listOf(
                                    com.music.bitchord.data.settings.AudioQuality.LOW to "Low · up to 64 kbps",
                                    com.music.bitchord.data.settings.AudioQuality.LOSSLESS to "Best available",
                                )) {
                                    Item(label + if (currentSettings.streamQuality == quality) " ✓" else "", onClick = {
                                        uiScope.launch { preferences.updateSettings { it.copy(streamQuality = quality) } }
                                    })
                                }
                            }
                            for (level in listOf(0, 25, 50, 75, 100)) {
                                Item("Volume $level%" + if (currentSettings.volume == level / 100f) " ✓" else "", onClick = {
                                    uiScope.launch { preferences.updateSettings { it.copy(volume = level / 100f) } }
                                })
                            }
                        }
                        Menu("File") {
                            Item("Open local music video…", onClick = {
                                val dialog = FileDialog(window, "Open local MP4 music video", FileDialog.LOAD)
                                try {
                                    dialog.isVisible = true
                                    dialog.files.firstOrNull()?.let { playback.playLocalVideo(it.toPath()) }
                                } finally { dialog.dispose() }
                            })
                            Item("Open local audio…", onClick = {
                                val dialog = FileDialog(window, "Open local audio", FileDialog.LOAD)
                                try {
                                    dialog.isVisible = true
                                    dialog.files.firstOrNull()?.let { playback.playLocalFile(it.toPath()) }
                                } finally {
                                    dialog.dispose()
                                }
                            })
                        }
                    }
                    ConvxMusicClientShell(
                        onModulesAction = { showModules = !showModules },
                        accountSubtitle = signedInAccount?.name ?: "Guest",
                        statusMessages = listOfNotNull(account.message, offlineMessage),
                        accountActionLabel = account.desktopActionLabel,
                        accountActionEnabled = account.canSignOut && !closing,
                        onAccountAction = accountHolder::signOut,
                    ) { modifier ->
                        if (showModules) {
                            ModulesScreen(
                                repository = moduleEnvironment.repository,
                                onPlay = { track -> playback.playTrack(track); showModules = false },
                                modifier = modifier,
                                onBack = { showModules = false },
                            )
                        } else {
                            val track = currentPlayback.track
                            val showVideo = track?.providerId == SelectedLocalAudio.PROVIDER_ID &&
                                SelectedLocalAudio.isVideoTitle(track.title)
                            // Keep the browser composition alive across audio/video switches.
                            // Its factory-scoped catalog and library holders are closed on disposal.
                            Column(modifier) {
                                if (showVideo) {
                                    val panel = remember { JFXPanel() }
                                    DisposableEffect(panel, playback) {
                                        playback.attachVideo(panel)
                                        onDispose { playback.detachVideo(panel) }
                                    }
                                    SwingPanel(factory = { panel }, modifier = Modifier.fillMaxWidth().height(260.dp))
                                }
                                key(signedInAccount?.dataSyncId, signedInAccount?.takeIf { it.dataSyncId.isBlank() }) {
                                    MusicBrowserScreen(
                                        playbackController = playback,
                                        modifier = Modifier.weight(1f),
                                        isSignedIn = signedInAccount != null,
                                        isSleepTimerActive = timerState.isActive,
                                        onSleepTimerRequested = { showSleepTimer = true },
                                        portableStore = portableStore,
                                        portableRepository = portableRepository,
                                        portableFiles = portableFiles,
                                    )
                                }
                            }
                        }
                    }
                    if (showSleepTimer) {
                        PlaybackSleepTimerSheet(timer = playback.sleepTimer, playback = currentPlayback,
                            darkTheme = true, onDismissRequest = { showSleepTimer = false })
                    }
                }
            }
        }
    } finally { mediaStartup.close() }
}
