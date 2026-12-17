package com.convx.music.ui.screens.wrapped

/** Picks the recap conclusion from genuine listener history, never a fixed donor track. */
internal fun wrappedConclusionTrack(trackIds: List<String>): String? =
    trackIds.firstOrNull { it.isNotBlank() }
