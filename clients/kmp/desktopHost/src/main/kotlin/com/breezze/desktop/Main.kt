package com.breezze.desktop

import androidx.compose.runtime.*
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.MenuBar
import java.awt.FileDialog
import androidx.compose.ui.window.application
import androidx.room.Room
import com.convx.music.account.SecureSessionStore
import com.convx.music.account.presentation.musicAccountPresentationModule
import com.convx.music.catalog.presentation.ConvxMusicClientShell
import com.convx.music.catalog.presentation.MusicBrowserScreen
import com.convx.music.catalog.presentation.catalogPresentationModule
import com.convx.music.library.libraryCoreModule
import com.convx.music.library.data.MusicLibraryDatabase
import com.convx.music.library.data.buildMusicLibraryDatabase
import com.convx.music.library.data.libraryDataModule
import com.convx.music.playback.AudioStreamResolver
import com.convx.music.modules.DesktopModuleStore
import com.convx.music.modules.ModuleEnvironment
import com.convx.music.modules.ModuleAudioStreamResolver
import com.convx.music.modules.ModulesScreen
import com.convx.music.playback.PlaybackSettingsRepository
import com.convx.music.playback.presentation.PlaybackSleepTimerSheet
import kotlinx.coroutines.launch
import com.convx.music.playback.data.PlaybackSettingsDatabase
import com.convx.music.playback.data.buildPlaybackSettingsDatabase
import com.convx.music.playback.data.playbackDataModule
import com.convx.music.playback.presentation.playbackPresentationModule
import com.music.innertube.innertubeDataModule
import javafx.application.Platform
import org.koin.compose.KoinApplication
import org.koin.compose.koinInject
import org.koin.dsl.module
import java.nio.file.Files
import java.nio.file.Path

private fun dataDirectory(): Path {
    val home = System.getProperty("user.home")
    val os = System.getProperty("os.name")
    return Files.createDirectories(when {
        os.startsWith("Windows") -> Path.of(System.getenv("LOCALAPPDATA") ?: home, "Breezze")
        os.startsWith("Mac") -> Path.of(home, "Library", "Application Support", "Breezze")
        else -> Path.of(System.getenv("XDG_DATA_HOME") ?: Path.of(home, ".local", "share").toString(), "breezze")
    })
}

fun main() {
    Platform.startup { Platform.setImplicitExit(false) }
    try {
        application {
            var closeWindow by remember { mutableStateOf<() -> Unit>({ exitApplication() }) }
            Window(onCloseRequest = { closeWindow() }, title = "Breezze") {
                val directory = remember { dataDirectory() }
                val moduleEnvironment = remember(directory) { ModuleEnvironment(DesktopModuleStore(directory.resolve("modules.json"))) }
                DisposableEffect(moduleEnvironment) { onDispose { moduleEnvironment.close() } }
                val library = remember { buildMusicLibraryDatabase(Room.databaseBuilder<MusicLibraryDatabase>(directory.resolve("library.db").toString())) }
                val settings = remember { buildPlaybackSettingsDatabase(Room.databaseBuilder<PlaybackSettingsDatabase>(directory.resolve("playback.db").toString())) }
                val guestModule = remember {
                    module {
                        single<SecureSessionStore> {
                            object : SecureSessionStore {
                                override suspend fun read(): String? = null
                                override suspend fun write(value: String) { error("Desktop secure storage unavailable") }
                                override suspend fun clear() = Unit
                            }
                        }
                    }
                }
                DisposableEffect(library, settings) { onDispose { library.close(); settings.close() } }
                KoinApplication(application = {
                    modules(libraryDataModule(library), playbackDataModule(settings), libraryCoreModule,
                        playbackPresentationModule(), guestModule, innertubeDataModule {
                            ModuleAudioStreamResolver(moduleEnvironment.repository, it)
                        },
                        musicAccountPresentationModule, catalogPresentationModule)
                }) {
                    val resolver = koinInject<AudioStreamResolver>()
                    val preferences = koinInject<PlaybackSettingsRepository>()
                    val portableStore = koinInject<com.convx.music.library.PortablePlaylistStore>()
                    val portableRepository = koinInject<com.convx.music.library.PlaylistRepository>()
                    val portableFiles = remember(window) { DesktopPlaylistFiles(window) }
                    val checkpoints = koinInject<com.convx.music.playback.PlaybackCheckpointRepository>()
                    val playback = remember(resolver, preferences, checkpoints) { DesktopPlaybackTransport(resolver, preferences, checkpoints) }
                    val timerState by playback.sleepTimer.state.collectAsState()
                    val currentPlayback by playback.playbackSnapshot.collectAsState()
                    val currentSettings by preferences.observeSettings().collectAsState(initial = com.convx.music.playback.PlaybackSettings())
                    val uiScope = rememberCoroutineScope()
                    var showSleepTimer by remember { mutableStateOf(false) }
                    var showModules by remember { mutableStateOf(false) }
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
                        Menu("Sources") {
                            Item("Manage modules…", onClick = { showModules = true })
                        }
                        Menu("Playback") {
                            Item("Sleep timer…", onClick = { showSleepTimer = true })
                            for (level in listOf(0, 25, 50, 75, 100)) {
                                Item("Volume $level%" + if (currentSettings.volume == level / 100f) " ✓" else "", onClick = {
                                    uiScope.launch { preferences.updateSettings { it.copy(volume = level / 100f) } }
                                })
                            }
                        }
                        Menu("File") {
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
                        accountSubtitle = "Guest",
                        accountActionLabel = "Sign-in unavailable",
                        accountActionEnabled = false,
                        onAccountAction = {},
                    ) { modifier ->
                        if (showModules) {
                            ModulesScreen(
                                repository = moduleEnvironment.repository,
                                onPlay = { track -> playback.playTrack(track); showModules = false },
                                modifier = modifier,
                                onBack = { showModules = false },
                            )
                        } else {
                            MusicBrowserScreen(playbackController = playback, modifier = modifier,
                                isSleepTimerActive = timerState.isActive,
                                onSleepTimerRequested = { showSleepTimer = true },
                                portableStore = portableStore, portableRepository = portableRepository, portableFiles = portableFiles)
                        }
                    }
                    if (showSleepTimer) {
                        PlaybackSleepTimerSheet(timer = playback.sleepTimer, playback = currentPlayback,
                            darkTheme = true, onDismissRequest = { showSleepTimer = false })
                    }
                }
            }
        }
    } finally { Platform.exit() }
}
