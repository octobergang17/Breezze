package com.breezze.desktop

import com.convx.music.account.MusicAccount
import com.convx.music.account.MusicAccountState
import com.convx.music.account.presentation.MusicAccountStateHolder
import com.music.innertube.InnertubeRepository
import com.music.innertube.YouTubeRepository
import com.music.innertube.account.InnertubeMusicAccountRepository
import com.music.innertube.models.AccountInfo
import java.nio.file.Files
import java.nio.file.Path
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout

class DesktopAccountRestoreTest {
    @Test
    fun validatedProfileRestoresAndSignOutPersistsAcrossReopen() = withSavedSession { directory ->
        val provider = TestProvider("channel-1")
        val holder = openHolder(directory, provider)
        try {
            val restored = holder.state.first { !it.isRestoring && it.desktopAccount != null }
            assertEquals(MusicAccount("channel-1", "Listener", "user@example.com"), restored.desktopAccount)
            holder.signOut()
            holder.state.first { !it.isWorking && it.account == MusicAccountState.SignedOut }
            assertNull(provider.cookie)
            assertNull(DesktopSecureSessionStore(directory).read())
        } finally {
            holder.close()
        }
        val reopened = openHolder(directory, provider)
        try {
            assertEquals(MusicAccountState.SignedOut, reopened.state.first { !it.isRestoring }.account)
        } finally {
            reopened.close()
        }
    }

    @Test
    fun mismatchedRemoteIdentityNeverOpensStoredLibrary() = withSavedSession { directory ->
        val provider = TestProvider("channel-2")
        val holder = openHolder(directory, provider)
        try {
            val rejected = holder.state.first { !it.isRestoring }
            assertEquals(MusicAccountState.SignedOut, rejected.account)
            assertNotNull(rejected.message)
            assertNull(provider.cookie)
            assertNull(DesktopSecureSessionStore(directory).read())
        } finally {
            holder.close()
        }
    }

    private fun openHolder(directory: Path, provider: InnertubeRepository) = MusicAccountStateHolder(
        InnertubeMusicAccountRepository(provider, DesktopSecureSessionStore(directory)),
        Dispatchers.Unconfined,
    )

    private fun withSavedSession(test: suspend (Path) -> Unit) = runBlocking {
        val directory = Files.createTempDirectory("breezze-restore")
        try {
            DesktopSecureSessionStore(directory).write(
                """{"cookie":"SID=session-cookie","visitorData":"visitor-data","dataSyncId":"channel-1","accountName":"Listener","accountEmail":"user@example.com","channelHandle":null,"thumbnailUrl":null}""",
            )
            withTimeout(10_000) { test(directory) }
        } finally {
            directory.toFile().deleteRecursively()
        }
    }

    private class TestProvider(private val channel: String) : InnertubeRepository by YouTubeRepository() {
        override var cookie: String? = null
        override var visitorData: String? = null
        override var dataSyncId: String? = null
        override suspend fun accountInfo() = Result.success(AccountInfo("Listener", "user@example.com", null, null, channel))
    }
}
