/**
 * Convx Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.convx.music.ui.screens.wrapped

import android.app.Activity
import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import java.text.NumberFormat
import org.koin.compose.koinInject

@Composable
fun WrappedScreen(navController: NavController) {
    val onClose: () -> Unit = {
        navController.previousBackStackEntry?.savedStateHandle?.set("wrapped_seen", true)
        navController.popBackStack()
    }
    BackHandler(onBack = onClose)

    val manager = koinInject<WrappedManager>()
    val view = LocalView.current
    DisposableEffect(view) {
        val window = (view.context as Activity).window
        val insetsController = WindowCompat.getInsetsController(window, view)
        insetsController.hide(WindowInsetsCompat.Type.systemBars())
        onDispose { insetsController.show(WindowInsetsCompat.Type.systemBars()) }
    }

    val state by manager.state.collectAsStateWithLifecycle()
    LaunchedEffect(manager) { manager.prepare() }

    ReplayStory(
        state = state,
        manager = manager,
        onClose = onClose,
        onShare = {
            val numbers = NumberFormat.getIntegerInstance()
            val text = "My Breezze Recap ${state.year}: ${numbers.format(state.totalMinutes)} minutes, " +
                "${numbers.format(state.uniqueSongCount)} songs" +
                (state.topArtists.firstOrNull()?.let { ", top artist ${it.artist.name}" } ?: "")
            val send = Intent(Intent.ACTION_SEND)
                .setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, text)
            view.context.startActivity(Intent.createChooser(send, null))
        },
    )
}
