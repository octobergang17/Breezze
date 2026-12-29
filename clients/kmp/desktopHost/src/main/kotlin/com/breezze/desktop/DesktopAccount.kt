package com.breezze.desktop

import com.convx.music.account.MusicAccount
import com.convx.music.account.MusicAccountState
import com.convx.music.account.presentation.MusicAccountPresentationState
import java.security.MessageDigest
import java.util.HexFormat

internal val MusicAccountPresentationState.desktopAccount: MusicAccount?
    get() = (account as? MusicAccountState.SignedIn)?.account

internal val MusicAccountPresentationState.desktopActionLabel: String
    get() = when {
        isRestoring -> "Checking…"
        isWorking -> "Signing out…"
        desktopAccount != null -> "Sign out"
        message != null -> "Forget saved session"
        else -> "Sign-in unavailable"
    }

internal val MusicAccountPresentationState.canSignOut: Boolean
    get() = !isRestoring && !isWorking && (desktopAccount != null || message != null)

// Never put a restored listener's queue into the device's guest checkpoint.
// Without a stable identifier the queue stays in memory for this session.
internal fun MusicAccount.desktopQueueFileName(): String? {
    val identity = when {
        dataSyncId.isNotBlank() -> "channel:$dataSyncId"
        !email.isNullOrBlank() -> "email:${email.orEmpty().trim().lowercase()}"
        else -> return null
    }
    val digest = MessageDigest.getInstance("SHA-256").digest(identity.encodeToByteArray())
    return "playback-${HexFormat.of().formatHex(digest)}.db"
}
