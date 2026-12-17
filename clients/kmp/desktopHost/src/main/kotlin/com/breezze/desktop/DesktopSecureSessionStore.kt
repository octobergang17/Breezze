package com.breezze.desktop

import com.convx.music.account.SecureSessionStore
import java.nio.ByteBuffer
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption
import java.nio.file.attribute.PosixFilePermission
import java.security.SecureRandom
import java.util.Base64
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** AES-GCM encrypted provider-session storage for the desktop host. */
internal class DesktopSecureSessionStore(
    private val directory: Path,
) : SecureSessionStore {
    private val keyFile = directory.resolve(KEY_FILE)
    private val sessionFile = directory.resolve(SESSION_FILE)

    override suspend fun read(): String? = withContext(Dispatchers.IO) {
        if (!Files.exists(sessionFile)) return@withContext null
        val keyBytes = readRequiredKey()
        val payload = Files.readAllBytes(sessionFile)
        require(payload.size > IV_BYTES + GCM_TAG_BYTES) { "Stored desktop session is incomplete." }

        val iv = payload.copyOfRange(0, IV_BYTES)
        val ciphertext = payload.copyOfRange(IV_BYTES, payload.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(
            Cipher.DECRYPT_MODE,
            SecretKeySpec(keyBytes, AES_ALGORITHM),
            GCMParameterSpec(GCM_TAG_BITS, iv),
        )
        cipher.doFinal(ciphertext).decodeToString()
    }

    override suspend fun write(value: String) = withContext(Dispatchers.IO) {
        require(value.isNotBlank()) { "The session is empty." }
        Files.createDirectories(directory)

        val keyBytes = if (Files.exists(keyFile)) {
            readRequiredKey()
        } else {
            KeyGenerator.getInstance(AES_ALGORITHM).apply {
                init(KEY_BITS, SecureRandom())
            }.generateKey().encoded.also { key ->
                writeKey(key)
            }
        }

        val iv = ByteArray(IV_BYTES).also(SecureRandom()::nextBytes)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(
            Cipher.ENCRYPT_MODE,
            SecretKeySpec(keyBytes, AES_ALGORITHM),
            GCMParameterSpec(GCM_TAG_BITS, iv),
        )
        val payload = ByteBuffer.allocate(iv.size + cipher.getOutputSize(value.encodeToByteArray().size))
            .put(iv)
            .put(cipher.doFinal(value.encodeToByteArray()))
            .array()
        writeAtomic(sessionFile, payload)
    }

    override suspend fun clear() = withContext(Dispatchers.IO) {
        Files.deleteIfExists(sessionFile)
        Files.deleteIfExists(keyFile)
    }

    private fun readRequiredKey(): ByteArray {
        require(Files.exists(keyFile)) { "Desktop session storage key is missing." }
        val decoded = Base64.getDecoder().decode(Files.readAllBytes(keyFile))
        require(decoded.size == KEY_BYTES) { "Desktop session storage key is invalid." }
        return decoded
    }

    private fun writeKey(key: ByteArray) {
        writeAtomic(keyFile, Base64.getEncoder().encode(key))
    }

    private fun writeAtomic(target: Path, bytes: ByteArray) {
        val temp = target.resolveSibling("${target.fileName}.${UUID.randomUUID()}.tmp")
        try {
            Files.write(
                temp,
                bytes,
                StandardOpenOption.CREATE_NEW,
                StandardOpenOption.WRITE,
            )
            restrictToOwner(temp)
            try {
                Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
            } catch (_: Exception) {
                Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING)
            }
            restrictToOwner(target)
        } finally {
            Files.deleteIfExists(temp)
        }
    }

    private fun restrictToOwner(path: Path) {
        runCatching {
            Files.setPosixFilePermissions(
                path,
                setOf(
                    PosixFilePermission.OWNER_READ,
                    PosixFilePermission.OWNER_WRITE,
                ),
            )
        }
    }

    private companion object {
        const val KEY_FILE = "breezze-session.key"
        const val SESSION_FILE = "breezze-session.enc"
        const val AES_ALGORITHM = "AES"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val KEY_BITS = 256
        const val KEY_BYTES = KEY_BITS / 8
        const val IV_BYTES = 12
        const val GCM_TAG_BITS = 128
        const val GCM_TAG_BYTES = GCM_TAG_BITS / 8
    }
}
