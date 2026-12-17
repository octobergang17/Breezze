package com.breezze.desktop

import java.nio.file.Files
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

class DesktopSecureSessionStoreTest {
    @Test
    fun encryptedSessionRoundTripsAndClears() = runBlocking {
        val directory = Files.createTempDirectory("breezze-session")
        val store = DesktopSecureSessionStore(directory)
        try {
            assertNull(store.read())
            store.write("{\"session\":\"test\"}")
            assertEquals("{\"session\":\"test\"}", store.read())
            store.clear()
            assertNull(store.read())
        } finally {
            directory.toFile().deleteRecursively()
        }
    }

    @Test
    fun tamperedCiphertextIsRejected() = runBlocking {
        val directory = Files.createTempDirectory("breezze-session-tamper")
        val store = DesktopSecureSessionStore(directory)
        try {
            store.write("secret")
            val sessionFile = directory.resolve("breezze-session.enc")
            val payload = Files.readAllBytes(sessionFile)
            payload[payload.lastIndex] = payload[payload.lastIndex].inc()
            Files.write(sessionFile, payload)
            assertFailsWith<Exception> { store.read() }
        } finally {
            directory.toFile().deleteRecursively()
        }
    }
}
