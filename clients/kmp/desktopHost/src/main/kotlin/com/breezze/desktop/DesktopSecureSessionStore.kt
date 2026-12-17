package com.breezze.desktop

import com.convx.music.account.SecureSessionStore
import com.sun.jna.platform.win32.Crypt32Util
import com.sun.jna.platform.win32.WinCrypt.CRYPTPROTECT_UI_FORBIDDEN
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.StandardOpenOption.CREATE
import java.nio.file.StandardOpenOption.WRITE
import java.nio.file.attribute.FileAttribute
import java.nio.file.attribute.PosixFileAttributes
import java.nio.file.attribute.PosixFilePermission.GROUP_WRITE
import java.nio.file.attribute.PosixFilePermission.OTHERS_WRITE
import java.nio.file.attribute.PosixFilePermissions
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** Current-user DPAPI on Windows, Convx's AES-GCM session format on POSIX. */
internal class DesktopSecureSessionStore(private val directory: Path) : SecureSessionStore {
    private val keyFile = directory.resolve("breezze-session.key")
    private val sessionFile = directory.resolve("breezze-session.enc")
    private val lockFile = directory.resolve("breezze-session.lock")
    private val windows = System.getProperty("os.name").startsWith("Windows")
    private val fileAttributes = if (windows) emptyArray<FileAttribute<*>>() else
        arrayOf(PosixFilePermissions.asFileAttribute(FILE_MODE))

    override suspend fun read(): String? = locked {
        if (Files.notExists(sessionFile, NOFOLLOW_LINKS)) return@locked null
        val payload = readPrivateFile(sessionFile)
        val bytes = if (windows) {
            withDpapi { Crypt32Util.cryptUnprotectData(payload, CRYPTPROTECT_UI_FORBIDDEN) }
        } else {
            require(payload.size > IV_BYTES + TAG_BITS / 8) { "Stored desktop session is incomplete." }
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, readKey(), GCMParameterSpec(TAG_BITS, payload, 0, IV_BYTES))
            cipher.doFinal(payload, IV_BYTES, payload.size - IV_BYTES)
        }
        bytes.decodeToString(throwOnInvalidSequence = true)
    }

    override suspend fun write(value: String) = locked {
        require(value.isNotBlank()) { "The session is empty." }
        val bytes = value.encodeToByteArray()
        require(bytes.size <= MAX_SESSION_BYTES) { "The session is too large for secure storage." }
        if (!Files.notExists(sessionFile, NOFOLLOW_LINKS)) checkPrivateFile(sessionFile)
        val payload = if (windows) {
            withDpapi { Crypt32Util.cryptProtectData(bytes, CRYPTPROTECT_UI_FORBIDDEN) }
        } else {
            val key = if (Files.notExists(keyFile, NOFOLLOW_LINKS)) {
                KeyGenerator.getInstance("AES").apply { init(KEY_BITS) }.generateKey().also {
                    writeAtomic(keyFile, Base64.getEncoder().encode(it.encoded))
                }
            } else {
                readKey()
            }
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, key)
            check(cipher.iv.size == IV_BYTES)
            cipher.iv + cipher.doFinal(bytes)
        }
        writeAtomic(sessionFile, payload)
    }

    override suspend fun clear() {
        locked {
            Files.deleteIfExists(sessionFile)
            Files.deleteIfExists(keyFile)
        }
    }

    private inline fun withDpapi(action: () -> ByteArray): ByteArray = try {
        action()
    } catch (failure: LinkageError) {
        throw IllegalStateException("Windows Data Protection is unavailable.", failure)
    }

    private fun readKey(): SecretKey {
        val decoded = Base64.getDecoder().decode(readPrivateFile(keyFile))
        require(decoded.size == KEY_BITS / 8) { "Desktop session storage key is invalid." }
        return SecretKeySpec(decoded, "AES")
    }

    // A JVM lock prevents overlapping FileChannel locks across store instances.
    // The stable lock file also serializes separate processes during key creation and logout.
    private suspend fun <T> locked(action: () -> T): T = mutex.withLock {
        withContext(Dispatchers.IO) {
            Files.createDirectories(directory)
            check(Files.isDirectory(directory, NOFOLLOW_LINKS)) { "Invalid session directory." }
            if (!windows) {
                val permissions = ownedAttributes(directory).permissions()
                check(GROUP_WRITE !in permissions && OTHERS_WRITE !in permissions) {
                    "Session directory is writable by other users."
                }
            }
            FileChannel.open(lockFile, setOf(CREATE, WRITE, NOFOLLOW_LINKS), *fileAttributes).use { channel ->
                checkPrivateFile(lockFile)
                channel.lock().use { action() }
            }
        }
    }

    private fun readPrivateFile(path: Path): ByteArray {
        checkPrivateFile(path)
        val bytes = Files.newInputStream(path, NOFOLLOW_LINKS).use { it.readNBytes(MAX_FILE_BYTES + 1) }
        require(bytes.size <= MAX_FILE_BYTES) { "Stored desktop session is too large." }
        return bytes
    }

    private fun writeAtomic(target: Path, bytes: ByteArray) {
        val temp = Files.createTempFile(directory, ".session-", ".tmp", *fileAttributes)
        try {
            checkPrivateFile(temp)
            Files.write(temp, bytes, WRITE, NOFOLLOW_LINKS)
            Files.move(temp, target, REPLACE_EXISTING, ATOMIC_MOVE)
        } finally {
            Files.deleteIfExists(temp)
        }
    }

    private fun checkPrivateFile(path: Path) {
        check(Files.isRegularFile(path, NOFOLLOW_LINKS)) { "Invalid session file." }
        if (!windows) {
            check(ownedAttributes(path).permissions() == FILE_MODE) { "Session file is not private." }
        }
    }

    private fun ownedAttributes(path: Path): PosixFileAttributes {
        val attrs = Files.readAttributes(path, PosixFileAttributes::class.java, NOFOLLOW_LINKS)
        val user = path.fileSystem.userPrincipalLookupService.lookupPrincipalByName(System.getProperty("user.name"))
        check(attrs.owner() == user) { "Unexpected session storage owner." }
        return attrs
    }

    private companion object {
        val mutex = Mutex()
        val FILE_MODE = PosixFilePermissions.fromString("rw-------")
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        // Match the Convx Keychain session limit and allow overhead for the DPAPI envelope.
        const val MAX_SESSION_BYTES = 65_536
        const val MAX_FILE_BYTES = 2 * MAX_SESSION_BYTES
        const val KEY_BITS = 256
        const val IV_BYTES = 12
        const val TAG_BITS = 128
    }
}
