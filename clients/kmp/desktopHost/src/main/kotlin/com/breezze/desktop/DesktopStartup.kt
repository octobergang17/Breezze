package com.breezze.desktop

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.awt.SwingWindow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.FrameWindowScope
import androidx.room.Room
import androidx.room.useReaderConnection
import com.convx.music.library.data.MusicLibraryDatabase
import com.convx.music.library.data.buildMusicLibraryDatabase
import com.convx.music.playback.data.PlaybackSettingsDatabase
import com.convx.music.playback.data.RoomPlaybackSettingsRepository
import com.convx.music.playback.data.buildPlaybackSettingsDatabase
import javafx.application.Platform
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.supervisorScope
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.awt.Color as AwtColor
import java.awt.Toolkit
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

private const val STARTUP_TIMEOUT_MILLIS = 15_000L

internal class DesktopMediaStartup {
    private val started = AtomicBoolean()
    private val initialized = AtomicBoolean()
    private val closing = AtomicBoolean()
    private val ready = CompletableDeferred<Unit>()

    suspend fun awaitReady(): Boolean {
        if (started.compareAndSet(false, true)) {
            thread(name = "Breezze JavaFX startup", isDaemon = true) {
                try {
                    Platform.startup {
                        initialized.set(true)
                        if (closing.get()) {
                            Platform.exit()
                        } else {
                            Platform.setImplicitExit(false)
                            ready.complete(Unit)
                        }
                    }
                } catch (failure: Exception) {
                    ready.completeExceptionally(failure)
                } catch (failure: LinkageError) {
                    ready.completeExceptionally(failure)
                }
            }
        }
        return withTimeoutOrNull(STARTUP_TIMEOUT_MILLIS) {
            ready.await()
            true
        } ?: false
    }

    fun close() {
        closing.set(true)
        if (initialized.get()) Platform.exit()
    }
}

private enum class DesktopStartupFailure(val message: String, val canRetry: Boolean) {
    Media("Close and reopen Breezze to retry starting the desktop audio engine.", false),
    MediaTimeout("The desktop audio engine is taking longer than expected.", true),
    Storage("Check that Breezze can read and write to its data folder, then try again.", true),
    StorageTimeout("Breezze is still opening your local library.", false),
}

internal suspend fun <T : Any> awaitDesktopStorage(
    opening: Deferred<T>,
    timeoutMillis: Long = STARTUP_TIMEOUT_MILLIS,
    onSlow: () -> Unit,
): T {
    val ready = withTimeoutOrNull(timeoutMillis) { opening.await() }
    if (ready != null) return ready
    onSlow()
    return opening.await()
}

private class DesktopStartupState(
    val storage: DesktopStorage?,
    val failure: DesktopStartupFailure?,
    val retry: () -> Unit,
)

@Composable
private fun rememberDesktopStartup(mediaStartup: DesktopMediaStartup): DesktopStartupState {
    var attempt by remember { mutableIntStateOf(0) }
    var storage by remember { mutableStateOf<DesktopStorage?>(null) }
    var failure by remember { mutableStateOf<DesktopStartupFailure?>(null) }
    LaunchedEffect(mediaStartup, attempt) {
        failure = null
        var resources: DesktopStorage? = null
        var stage = DesktopStartupFailure.Media
        try {
            if (!mediaStartup.awaitReady()) {
                failure = DesktopStartupFailure.MediaTimeout
                return@LaunchedEffect
            }
            stage = DesktopStartupFailure.Storage
            storage = supervisorScope {
                val opening = async(Dispatchers.IO) { openDesktopStorage().also { resources = it } }
                awaitDesktopStorage(opening) { failure = DesktopStartupFailure.StorageTimeout }
            }
            failure = null
            awaitCancellation()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            failure = stage
        } catch (_: LinkageError) {
            failure = stage
        } finally {
            withContext(NonCancellable + Dispatchers.IO) { resources?.close() }
        }
    }
    return DesktopStartupState(storage, failure, retry = { attempt++ })
}

internal class DesktopStorage(
    val directory: Path,
    val library: MusicLibraryDatabase,
    val settings: PlaybackSettingsDatabase,
    val systemAllowsMotion: Boolean,
    val animateLaunchExit: Boolean,
) {
    fun close() {
        try {
            settings.close()
        } finally {
            library.close()
        }
    }
}

private suspend fun openDesktopStorage(): DesktopStorage {
    val home = System.getProperty("user.home")
    val os = System.getProperty("os.name")
    val directory = Files.createDirectories(when {
        os.startsWith("Windows") -> Path.of(System.getenv("LOCALAPPDATA") ?: home, "Breezze")
        os.startsWith("Mac") -> Path.of(home, "Library", "Application Support", "Breezze")
        else -> Path.of(System.getenv("XDG_DATA_HOME") ?: Path.of(home, ".local", "share").toString(), "breezze")
    })
    val library = buildMusicLibraryDatabase(Room.databaseBuilder<MusicLibraryDatabase>(directory.resolve("library.db").toString()))
    var settings: PlaybackSettingsDatabase? = null
    try {
        val playback = buildPlaybackSettingsDatabase(Room.databaseBuilder<PlaybackSettingsDatabase>(directory.resolve("playback.db").toString()))
        settings = playback
        library.useReaderConnection { }
        val reducedMotion = RoomPlaybackSettingsRepository(playback.playbackSettingsDao()).getSettings().reducedMotion
        // AWT exposes this operating-system preference on GTK desktops with XSettings.
        // Unknown settings take the static path, including on macOS and Windows.
        val systemAllowsMotion = Toolkit.getDefaultToolkit().getDesktopProperty("gnome.Gtk/EnableAnimations") == 1
        return DesktopStorage(directory, library, playback, systemAllowsMotion, systemAllowsMotion && !reducedMotion)
    } catch (failure: Throwable) {
        try {
            settings?.close()
        } finally {
            library.close()
        }
        throw failure
    }
}

@OptIn(ExperimentalComposeUiApi::class)
@Composable
internal fun DesktopLaunchWindow(
    mediaStartup: DesktopMediaStartup,
    onCloseRequest: () -> Unit,
    content: @Composable FrameWindowScope.(DesktopStorage) -> Unit,
) {
    SwingWindow(
        onCloseRequest = onCloseRequest,
        title = "Breezze",
        icon = painterResource("breezze-app-icon-1024.png"),
        init = { window ->
            window.background = AwtColor.BLACK
            window.contentPane.background = AwtColor.BLACK
        },
    ) {
        val startup = rememberDesktopStartup(mediaStartup)
        val storage = startup.storage
        Box(Modifier.fillMaxSize()) {
            if (storage != null) content(this@SwingWindow, storage)
            AnimatedVisibility(
                visible = storage == null,
                enter = EnterTransition.None,
                exit = if (storage?.animateLaunchExit == true) fadeOut(tween(160)) else ExitTransition.None,
            ) {
                DesktopLaunchScreen(startup.failure, startup.retry, onCloseRequest)
            }
        }
    }
}

@Composable
private fun DesktopLaunchScreen(
    failure: DesktopStartupFailure?,
    onRetry: () -> Unit,
    onClose: () -> Unit,
) {
    Box(Modifier.fillMaxSize().background(Color.Black), contentAlignment = Alignment.Center) {
        if (failure == null) {
            val mark = painterResource("breezze-symbol-white.svg")
            Image(
                painter = mark,
                contentDescription = "Breezze",
                modifier = Modifier.width(88.dp).aspectRatio(mark.intrinsicSize.width / mark.intrinsicSize.height),
                contentScale = ContentScale.Fit,
            )
        } else {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                BasicText(
                    text = failure.message,
                    style = TextStyle(color = Color.White, fontSize = 16.sp, textAlign = TextAlign.Center),
                )
                Box(
                    modifier = Modifier
                        .heightIn(min = 44.dp)
                        .clickable(role = Role.Button, onClick = if (failure.canRetry) onRetry else onClose)
                        .padding(horizontal = 16.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    BasicText(
                        text = if (failure.canRetry) "Try again" else "Close Breezze",
                        style = TextStyle(color = Color.White, fontSize = 16.sp),
                    )
                }
            }
        }
    }
}
