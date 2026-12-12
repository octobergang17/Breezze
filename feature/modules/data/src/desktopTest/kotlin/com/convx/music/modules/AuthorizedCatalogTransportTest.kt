package com.convx.music.modules

import com.convx.music.playback.AudioStreamResolver
import com.convx.music.playback.NativeAudioCapabilities
import com.convx.music.playback.PlaybackAudioStream
import com.convx.music.playback.PlaybackRequestTrack
import com.music.spine.EclipseAddon
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assume.assumeTrue
import java.net.URI
import java.nio.file.Files
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertTrue

/** Tests the native module route and full audio decoding without requiring a UI or audio device. */
class AuthorizedCatalogTransportTest {
    @Test fun nativeAddonResolvesAndDecodesFullRecordings() = runBlocking {
        val mode = System.getenv("BREEZZE_CATALOG_ACCEPTANCE")
        assumeTrue(mode != null)
        require(mode == "live" || mode == "fixture") { "Unknown catalog acceptance mode" }
        val fixture = mode == "fixture"
        val manifest = requiredEnvironment("BREEZZE_CATALOG_MANIFEST_URL")
        require(allowedAddress(manifest, fixture)) { "Catalog endpoint does not match the acceptance mode" }
        val recordings = runCatching { readRecordings(requiredEnvironment("BREEZZE_CATALOG_RECORDINGS")) }
            .getOrElse { error("Configure the expected recording metadata as a JSON array") }
        require(recordings.map { it.id }.distinct().size >= 2 && recordings.map { it.artist }.distinct().size >= 2) {
            "Configure at least two distinct recordings from different artists"
        }
        val directory = Files.createTempDirectory("breezze-catalog-acceptance")
        val environment = ModuleEnvironment(DesktopModuleStore(directory.resolve("modules.json")))
        try {
            val repository = environment.repository
            require(runCatching { repository.addSource(manifest) }.isSuccess) { "Failed to read the catalog manifest" }
            val preferences = repository.preferences.value
            val module = preferences.modules.singleOrNull()
            require(module?.type == EclipseAddon.TYPE) { "Configure one Eclipse HTTP add-on" }
            require(runCatching { repository.setEnabled(preferences.key(module), true) }.isSuccess) {
                "Failed to enable the catalog add-on"
            }
            val resolver = ModuleAudioStreamResolver(repository, object : AudioStreamResolver {
                override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> =
                    Result.failure(IllegalStateException("The acceptance route requires the configured add-on"))
            }, NativeAudioCapabilities::desktop)
            recordings.forEachIndexed { index, expected ->
                val recording = repository.search(expected.query).tracks.singleOrNull { row ->
                    row.track.let { it.id == expected.id && it.title == expected.title && it.artist == expected.artist }
                }
                require(recording != null && abs(recording.track.duration - expected.seconds) <= 1) {
                    "Recording ${index + 1} failed exact catalog identity or duration verification"
                }
                val stream = resolver.resolve(recording.playbackRequest()).getOrNull()
                require(stream != null && allowedAddress(stream.url, fixture)) {
                    "Recording ${index + 1} did not return an eligible stream"
                }
                val decoded = decode(stream.url, fixture)
                assertTrue(abs(decoded.seconds - expected.seconds) <= maxOf(1.5, expected.seconds * 0.01),
                    "Recording ${index + 1} did not decode to its expected full duration")
                assertTrue(decoded.nonSilentSamples >= SAMPLE_RATE / 5,
                    "Recording ${index + 1} did not decode to non-silent audio")
                println("$mode recording ${index + 1}: exact identity and non-silent audio decoded through end of stream")
            }
        } finally {
            environment.close()
            directory.toFile().deleteRecursively()
        }
    }

    private fun decode(url: String, fixture: Boolean): DecodedAudio {
        val protocols = if (fixture) "http,tcp" else "https,tls,tcp"
        val arguments = buildList {
            addAll(listOf("ffmpeg", "-nostdin", "-loglevel", "error", "-xerror", "-rw_timeout", "15000000", "-protocol_whitelist", protocols))
            if (!fixture) addAll(listOf("-tls_verify", "1"))
            addAll(listOf("-i", url, "-map", "0:a:0", "-vn", "-ar", SAMPLE_RATE.toString(), "-ac", "1", "-f", "u8", "pipe:1"))
        }
        val process = ProcessBuilder(arguments).redirectError(ProcessBuilder.Redirect.DISCARD).start()
        val audio = CompletableFuture.supplyAsync {
            process.inputStream.use { output ->
                var samples = 0L
                var nonSilentSamples = 0L
                val buffer = ByteArray(8_192)
                while (true) {
                    val read = output.read(buffer)
                    if (read < 0) break
                    samples += read
                    for (index in 0 until read) {
                        if (abs((buffer[index].toInt() and 0xff) - 128) > 2) nonSilentSamples++
                    }
                }
                DecodedAudio(samples.toDouble() / SAMPLE_RATE, nonSilentSamples)
            }
        }
        try {
            check(process.waitFor(90, TimeUnit.SECONDS) && process.exitValue() == 0) {
                "Audio decoding did not finish successfully"
            }
            return audio.get(5, TimeUnit.SECONDS)
        } finally {
            if (process.isAlive) process.destroyForcibly()
        }
    }

    private fun requiredEnvironment(key: String): String =
        requireNotNull(System.getenv(key)?.takeIf(String::isNotBlank)) { "Configure $key" }

    private fun allowedAddress(value: String, fixture: Boolean): Boolean {
        val uri = runCatching { URI(value) }.getOrNull() ?: return false
        return uri.userInfo == null && if (fixture) {
            uri.scheme == "http" && uri.host in setOf("localhost", "127.0.0.1")
        } else {
            uri.scheme == "https" && !uri.host.isNullOrBlank()
        }
    }

    private fun readRecordings(value: String) = Json.parseToJsonElement(value).jsonArray.map { item ->
        val row = item.jsonObject
        ExpectedRecording(
            row.getValue("id").jsonPrimitive.content,
            row.getValue("query").jsonPrimitive.content,
            row.getValue("title").jsonPrimitive.content,
            row.getValue("artist").jsonPrimitive.content,
            row.getValue("durationSeconds").jsonPrimitive.int,
        ).also {
            require(it.id.isNotBlank() && it.query.isNotBlank() && it.title.isNotBlank() && it.artist.isNotBlank())
            require(it.seconds > 0)
        }
    }

    private data class ExpectedRecording(val id: String, val query: String, val title: String, val artist: String, val seconds: Int)
    private data class DecodedAudio(val seconds: Double, val nonSilentSamples: Long)

    private companion object {
        const val SAMPLE_RATE = 8_000
    }
}
