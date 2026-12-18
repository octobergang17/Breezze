package com.breezze.desktop

import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assume.assumeTrue

class DesktopSecureSessionStoreTest {
    @Test
    fun encryptedSessionRoundTripsAndClears() = withStore { directory, store ->
        assertNull(store.read())
        val value = "{\"session\":\"test\"}"
        store.write(value)
        val second = DesktopSecureSessionStore(directory)
        assertEquals(value, second.read())
        val payload = Files.readAllBytes(directory.resolve("breezze-session.enc"))
        assertFalse(payload.decodeToString().contains(value))
        if (System.getProperty("os.name").startsWith("Windows")) {
            assertFalse(Files.exists(directory.resolve("breezze-session.key")))
        }
        second.clear()
        assertNull(store.read())
        assertFalse(Files.exists(directory.resolve("breezze-session.key")))
        assertFalse(Files.exists(directory.resolve("breezze-session.enc")))
    }

    @Test
    fun invalidWritesPreserveTheExistingSession() = withStore { _, store ->
        store.write("original")
        assertFailsWith<IllegalArgumentException> { store.write(" ") }
        assertFailsWith<IllegalArgumentException> { store.write("x".repeat(65_537)) }
        assertEquals("original", store.read())
    }

    @Test
    fun tamperedCiphertextIsRejected() = withStore { directory, store ->
        store.write("secret")
        val sessionFile = directory.resolve("breezze-session.enc")
        val payload = Files.readAllBytes(sessionFile)
        payload[payload.lastIndex] = payload.last().inc()
        Files.write(sessionFile, payload)
        assertFailsWith<Exception> { store.read() }
    }

    @Test
    fun simultaneousStoresNeverObserveMismatchedKeysOrPartialSessions() = withStore { directory, store ->
        val values = List(32) { "session $it" }
        coroutineScope {
            values.forEach { value ->
                launch(Dispatchers.Default) {
                    val other = DesktopSecureSessionStore(directory)
                    other.write(value)
                    assertTrue(other.read() in values)
                }
            }
        }
        assertTrue(store.read() in values)
        coroutineScope {
            values.forEachIndexed { index, value ->
                launch(Dispatchers.Default) {
                    val other = DesktopSecureSessionStore(directory)
                    if (index % 2 == 0) other.clear() else other.write(value)
                    other.read()?.let { assertTrue(it in values) }
                }
            }
        }
        store.clear()
        assertNull(store.read())
    }

    @Test
    fun privateFilesAreRequiredEvenWhenReopening() = withStore { directory, store ->
        assumeTrue("posix" in directory.fileSystem.supportedFileAttributeViews())
        store.write("secret")
        val key = directory.resolve("breezze-session.key")
        val session = directory.resolve("breezze-session.enc")
        for (path in listOf(key, session, directory.resolve("breezze-session.lock"))) {
            val permissions = Files.getPosixFilePermissions(path)
            assertEquals("rw-------", PosixFilePermissions.toString(permissions))
            Files.setPosixFilePermissions(path, PosixFilePermissions.fromString("rw-r--r--"))
            assertFailsWith<IllegalStateException> { store.read() }
            assertFailsWith<IllegalStateException> { store.write("replacement") }
            Files.setPosixFilePermissions(path, permissions)
            assertEquals("secret", store.read())
        }
        store.clear()
        assertNull(store.read())
    }

    @Test
    fun unsafeDirectoryFailsBeforeWritingCredentials() = withStore { directory, store ->
        assumeTrue("posix" in directory.fileSystem.supportedFileAttributeViews())
        Files.setPosixFilePermissions(directory, PosixFilePermissions.fromString("rwxrwx---"))
        assertFailsWith<IllegalStateException> { store.write("secret") }
        Files.list(directory).use { assertEquals(0L, it.count()) }
    }

    @Test
    fun keySymlinkCannotRedirectCredentialAccess() = withStore { directory, store ->
        assumeTrue("posix" in directory.fileSystem.supportedFileAttributeViews())
        store.write("secret")
        val key = directory.resolve("breezze-session.key")
        val moved = Files.move(key, directory.resolve("other.key"))
        Files.createSymbolicLink(key, moved)
        assertFailsWith<IllegalStateException> { store.read() }
        assertFailsWith<IllegalStateException> { store.write("replacement") }
    }

    private fun withStore(test: suspend (Path, DesktopSecureSessionStore) -> Unit) = runBlocking {
        val directory = Files.createTempDirectory("breezze-session")
        try {
            test(directory, DesktopSecureSessionStore(directory))
        } finally {
            directory.toFile().deleteRecursively()
        }
    }
}
