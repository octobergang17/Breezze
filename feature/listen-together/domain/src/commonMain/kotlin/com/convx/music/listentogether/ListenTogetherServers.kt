/**
 * Convx Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.convx.music.listentogether

import kotlinx.serialization.Serializable

@Serializable
data class ListenTogetherServer(
    val name: String,
    val url: String,
    val location: String,
    val operator: String
)

object ListenTogetherServers {
    fun configuredServer(url: String?): List<ListenTogetherServer> = url?.let {
        listOf(ListenTogetherServer("Breezze", it, "Managed service", "Breezze"))
    }.orEmpty()
}
