package com.convx.music.listentogether

import java.net.URI
import java.net.URLEncoder

internal object ListeningServerUrls {
    const val BREEZZE_SCHEME = "breezze"
    private val loopbackHosts = setOf("localhost", "127.0.0.1", "10.0.2.2")
    // These previously shipped as defaults or built-in choices.
    private val upstreamHosts = setOf(
        "api.bitchord.kushagrasingh.in",
        "bitchord-listen-together.onrender.com",
        "convx-sync.cosmictaser-dev.workers.dev",
        "devilmi-vivi-music-listen-together.hf.space",
        "vivimusic-listen-together.onrender.com",
    )

    fun party(url: String?): String? = normalize(url, secureScheme = "https", localScheme = "http")

    fun room(url: String?): String? = normalize(url, secureScheme = "wss", localScheme = "ws")

    fun isPartyScheme(scheme: String?): Boolean =
        scheme.equals(BREEZZE_SCHEME, ignoreCase = true) || scheme.equals("convx", ignoreCase = true)

    fun partyInvite(code: String, server: String): String =
        "$BREEZZE_SCHEME://party/$code?server=" + URLEncoder.encode(server, "UTF-8")

    fun roomInvite(code: String): String = "$BREEZZE_SCHEME://listen?code=$code"

    private fun normalize(input: String?, secureScheme: String, localScheme: String): String? {
        val url = input?.trim()?.trimEnd('/')?.takeIf { it.isNotEmpty() } ?: return null
        val uri = runCatching { URI(url) }.getOrNull() ?: return null
        val host = uri.host?.trimEnd('.')?.lowercase() ?: return null
        val scheme = uri.scheme?.lowercase() ?: return null
        val allowedScheme = scheme == secureScheme || (scheme == localScheme && host in loopbackHosts)
        if (!allowedScheme || host in upstreamHosts || uri.port == 0 || uri.port > 65_535 ||
            uri.rawUserInfo != null || uri.rawQuery != null || uri.rawFragment != null
        ) return null
        return scheme + "://" + uri.rawAuthority.lowercase() + uri.rawPath
    }
}
