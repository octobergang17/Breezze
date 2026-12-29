package com.convx.music.modules

import com.convx.music.playback.AudioStreamResolver
import com.convx.music.playback.PlaybackAudioStream
import com.convx.music.playback.PlaybackRequestTrack
import com.music.spine.ModuleSearchResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class ModulePreferredPlaybackTest {
    private val request = PlaybackRequestTrack("youtube_music", "video", "Song", listOf("Artist"), 200_000L)
    private val source = "https://source.example/index.json"
    private fun quality(arguments: List<String>): String =
        moduleJson.parseToJsonElement(arguments[2]).jsonObject.getValue("settings").jsonObject
            .getValue("quality").jsonObject.getValue("value").jsonPrimitive.content

    @Test fun followsPriorityAndFallsBackWhenThePreferredModuleCannotStream() = runTest {
        val transport = FixtureTransport().apply {
            respond(source, """{"category:modules":[
                {"id":"first","name":"First","download":"first.js"},
                {"id":"second","name":"Second","download":"second.js"}
            ]}""")
            respond("https://source.example/first.js", "first")
            respond("https://source.example/second.js", "second")
        }
        val scripts = FixtureScripts().apply {
            manifest = moduleJson.decodeFromString("""{"settings":{"quality":{"defaultValue":"default"}}}""")
            responseFor = { export, arguments ->
                if (export == "searchTracks") """{"tracks":[{"id":"song","title":"Song","artist":"Artist","duration":200}]}"""
                else if (quality(arguments) == "first") """{"streamUrl":null}"""
                else """{"streamUrl":"https://cdn.example/second","mimeType":"audio/flac"}"""
            }
        }
        val repository = ModuleRepository(ModuleClient(transport, scripts), FixtureStore())
        repository.addSource(source)
        val keys = repository.preferences.value.modules.map(repository.preferences.value::key)
        keys.forEachIndexed { index, key ->
            repository.setEnabled(key, true)
            repository.saveSettings(key, mapOf("quality" to if (index == 0) "first" else "second"))
        }
        val resolver = ModuleAudioStreamResolver(repository, object : AudioStreamResolver {
            override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> = error("Unexpected YouTube fallback")
        })
        assertEquals("https://cdn.example/second", resolver.resolve(request).getOrThrow().url)
        assertEquals(listOf("first", "second"), scripts.calls.filter { it.first == "getTrackStreamUrl" }.map { quality(it.second) })
        scripts.calls.clear()
        repository.move(keys[1], -1)
        assertEquals("https://cdn.example/second", resolver.resolve(request).getOrThrow().url)
        assertEquals(listOf("second"), scripts.calls.filter { it.first == "getTrackStreamUrl" }.map { quality(it.second) })
    }

    @Test fun providerDenialStopsCandidateSourceAndCatalogFallbackEvenDuringRecovery() = runTest {
        val transport = FixtureTransport()
        val store = FixtureStore()
        val first = "https://first.example"
        val second = "https://second.example"
        val rows = """{"tracks":[
          {"id":"one","title":"Song","artist":"Artist","duration":200},
          {"id":"two","title":"Song","artist":"Artist","duration":200}
        ]}"""
        val search = "$first/search?q=Song%20Artist"
        val stream = "$first/stream/one"
        val repository = ModuleRepository(ModuleClient(transport, FixtureScripts()), store)
        for (base in listOf(first, second)) {
            val manifest = "$base/manifest.json"
            transport.respond(manifest, """{"id":"addon","name":"Addon"}""")
            transport.respond("$base/search?q=Song%20Artist", rows)
            transport.respond("$base/stream/one", """{"url":"$base/one.flac"}""")
            transport.respond("$base/stream/two", """{"url":"$base/two.flac"}""")
            repository.addSource(manifest)
            repository.setEnabled(repository.preferences.value.key(repository.preferences.value.modules.last()), true)
        }
        var catalogCalls = 0
        val failed = PlaybackAudioStream("https://old.example/audio", "audio/mp4", request.durationMs, 128_000)
        val resolver = ModuleAudioStreamResolver(repository, object : AudioStreamResolver {
            override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> {
                catalogCalls++
                return Result.success(failed)
            }
        })
        for (status in listOf(401, 403, 451)) {
            for (endpoint in listOf(search, stream)) {
                val original = transport.responses.getValue(endpoint)
                transport.responses[endpoint] = ModuleHttpResponse(status, "")
                transport.requests.clear()
                assertEquals(status, (resolver.resolve(request).exceptionOrNull() as? ModuleHttpException)?.status)
                assertEquals(status, (resolver.resolveAfterFailure(request, failed).exceptionOrNull() as? ModuleHttpException)?.status)
                val expected = if (endpoint == search) listOf(search) else listOf(search, stream)
                assertEquals(expected + expected, transport.requests)
                transport.responses[endpoint] = original
            }
        }
        transport.respond(stream, """{"url":"$first/protected.flac","encrypted":true}""")
        assertTrue(resolver.resolve(request).isFailure)
        transport.responses[stream] = ModuleHttpResponse(503, "")
        assertEquals("$first/two.flac", resolver.resolve(request).getOrThrow().url)
        transport.responses[search] = ModuleHttpResponse(503, "")
        assertEquals("$second/one.flac", resolver.resolve(request).getOrThrow().url)
        transport.responses["$second/search?q=Song%20Artist"] = ModuleHttpResponse(403, "")
        assertTrue(resolver.resolve(request).isFailure)
        assertEquals(0, catalogCalls)
    }

    @Test fun stalledPreferredSourceDoesNotStarveNextEnabledProvider() = runTest {
        val transport = FixtureTransport().apply {
            respond(source, """{"category:modules":[
                {"id":"slow","name":"Slow","download":"slow.js"},
                {"id":"fast","name":"Fast","download":"fast.js"}
            ]}""")
            respond("https://source.example/slow.js", "slow")
            respond("https://source.example/fast.js", "fast")
        }
        val scripts = FixtureScripts().apply {
            manifest = moduleJson.decodeFromString("""{"settings":{"quality":{"defaultValue":"default"}}}""")
            responseFor = { export, arguments ->
                if (quality(arguments) == "slow") delay(60_000L)
                if (export == "searchTracks") """{"tracks":[{"id":"song","title":"Song","artist":"Artist","duration":200}]}"""
                else """{"streamUrl":"https://cdn.example/fast","mimeType":"audio/flac"}"""
            }
        }
        val repository = ModuleRepository(ModuleClient(transport, scripts), FixtureStore())
        repository.addSource(source)
        repository.preferences.value.modules.forEach { module ->
            val key = repository.preferences.value.key(module)
            repository.setEnabled(key, true)
            repository.saveSettings(key, mapOf("quality" to module.id))
        }
        val resolver = ModuleAudioStreamResolver(repository, object : AudioStreamResolver {
            override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> =
                error("The next enabled provider should be used before the catalog fallback")
        })
        assertEquals("https://cdn.example/fast", resolver.resolve(request).getOrThrow().url)
        assertEquals(5_000L, testScheduler.currentTime)
        assertEquals(listOf("slow", "fast"), scripts.calls.filter { it.first == "searchTracks" }.map { quality(it.second) })
    }

    @Test fun stalledExplicitModuleReturnsFailureWithoutSubstitutionAndCanBeRetried() = runTest {
        val transport = FixtureTransport().apply {
            respond(source, """{"category:modules":[{"id":"m","name":"Module","download":"main.js"}]}""")
            respond("https://source.example/main.js", "source")
        }
        var stalled = true
        val scripts = FixtureScripts().apply {
            responseFor = { _, _ ->
                if (stalled) delay(60_000L)
                """{"streamUrl":"https://cdn.example/audio","mimeType":"audio/flac"}"""
            }
        }
        val repository = ModuleRepository(ModuleClient(transport, scripts), FixtureStore())
        repository.addSource(source)
        val key = repository.preferences.value.key(repository.preferences.value.modules.single())
        repository.setEnabled(key, true)
        var fallbackCalls = 0
        val resolver = ModuleAudioStreamResolver(repository, object : AudioStreamResolver {
            override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> {
                fallbackCalls++
                return Result.success(PlaybackAudioStream("https://other.example/audio", "audio/mp4", null, 0))
            }
        })
        val explicit = ModuleTrack(key, "Module", ModuleSearchResult(id = "song")).playbackRequest()
        val failed = resolver.resolve(explicit)
        assertTrue(failed.isFailure)
        assertEquals("The selected module did not resolve playback in time", failed.exceptionOrNull()?.message)
        assertEquals(15_000L, testScheduler.currentTime)
        assertEquals(0, fallbackCalls)

        // Caller cancellation is not converted into a playback failure or swallowed.
        assertFailsWith<kotlinx.coroutines.TimeoutCancellationException> {
            kotlinx.coroutines.withTimeout(100L) { resolver.resolve(explicit) }
        }
        assertEquals(15_100L, testScheduler.currentTime)
        assertEquals(0, fallbackCalls)

        // A timed-out or cancelled resolution must release the repository mutex.
        stalled = false
        assertEquals("https://cdn.example/audio", resolver.resolve(explicit).getOrThrow().url)
        assertEquals(0, fallbackCalls)
    }

    @Test fun malformedAndRemovedExplicitProvidersNeverInvokeCatalogFallback() = runTest {
        val repository = ModuleRepository(ModuleClient(FixtureTransport(), FixtureScripts()), FixtureStore())
        var fallbackCalls = 0
        val resolver = ModuleAudioStreamResolver(repository, object : AudioStreamResolver {
            override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> {
                fallbackCalls++
                return Result.success(PlaybackAudioStream("https://other.example/audio", "audio/mp4", null, 0))
            }
        })
        val malformed = request.copy(providerId = "spine:!")
        val removed = ModuleTrack("removed-source", "Removed", ModuleSearchResult(id = "song")).playbackRequest()
        assertTrue(resolver.resolve(malformed).isFailure)
        assertTrue(resolver.resolve(removed).isFailure)
        val rejected = PlaybackAudioStream("https://old.example/audio", "audio/mp4", null, 0)
        assertTrue(resolver.resolveAfterFailure(removed, rejected).isFailure)
        assertEquals(0, fallbackCalls)
    }

    @Test fun incompatiblePreferredFormatFallsBackWithoutChangingRecordingIdentity() = runTest {
        val transport = FixtureTransport().apply {
            respond(source, """{"category:modules":[{"id":"m","name":"Module","download":"main.js"}]}""")
            respond("https://source.example/main.js", "source")
        }
        val scripts = FixtureScripts().apply {
            responseFor = { export, _ ->
                if (export == "searchTracks") """{"tracks":[{"id":"song","title":"Song","artist":"Artist","duration":200}]}"""
                else """{"streamUrl":"https://cdn.example/audio","mimeType":"audio/flac"}"""
            }
        }
        val repository = ModuleRepository(ModuleClient(transport, scripts), FixtureStore())
        repository.addSource(source)
        val key = repository.preferences.value.key(repository.preferences.value.modules.single())
        repository.setEnabled(key, true)
        var forwarded: PlaybackRequestTrack? = null
        val resolver = ModuleAudioStreamResolver(repository, object : AudioStreamResolver {
            override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> {
                forwarded = track
                return Result.success(PlaybackAudioStream("https://example.test/audio", "audio/mp4", track.durationMs, 128000))
            }
        }, accepts = { it.mimeType == "audio/mp4" })
        assertEquals("https://example.test/audio", resolver.resolve(request).getOrThrow().url)
        assertEquals(request, forwarded)
        forwarded = null
        val explicit = ModuleTrack(key, "Module", ModuleSearchResult(id = "song")).playbackRequest()
        assertTrue(resolver.resolve(explicit).isFailure)
        assertEquals(null, forwarded)
    }

    @Test fun alternateRecordingsOrProviderOutagesRetainTheOriginalCatalogResolver() = runTest {
        val transport = FixtureTransport().apply {
            respond(source, """{"category:modules":[{"id":"m","name":"Module","download":"main.js"}]}""")
            respond("https://source.example/main.js", "source")
        }
        val scripts = FixtureScripts()
        val repository = ModuleRepository(ModuleClient(transport, scripts), FixtureStore())
        repository.addSource(source)
        val key = repository.preferences.value.key(repository.preferences.value.modules.single())
        repository.setEnabled(key, true)
        val resolver = ModuleAudioStreamResolver(repository, object : AudioStreamResolver {
            override suspend fun resolve(track: PlaybackRequestTrack) =
                Result.success(PlaybackAudioStream("https://youtube.example/audio", "audio/mp4", track.durationMs, 128_000))
        })
        scripts.answer = """{"tracks":[{"id":"live","title":"Song (Live)","artist":"Artist","duration":200}]}"""
        assertEquals("https://youtube.example/audio", resolver.resolve(request).getOrThrow().url)
        assertTrue(scripts.calls.all { it.first == "searchTracks" })
        scripts.failure = IllegalStateException("Provider offline")
        assertEquals("https://youtube.example/audio", resolver.resolve(request).getOrThrow().url)
        scripts.failure = CancellationException("cancelled")
        assertFailsWith<CancellationException> { resolver.resolve(request) }
    }

    @Test fun incompleteIdentityNeverOpensAnAutomaticReplacementStream() = runTest {
        val transport = FixtureTransport().apply {
            respond(source, """{"category:modules":[{"id":"m","name":"Module","download":"main.js"}]}""")
            respond("https://source.example/main.js", "source")
        }
        val scripts = FixtureScripts()
        val repository = ModuleRepository(ModuleClient(transport, scripts), FixtureStore())
        repository.addSource(source)
        repository.setEnabled(repository.preferences.value.key(repository.preferences.value.modules.single()), true)
        scripts.answer = """{"tracks":[{"id":"unknown","title":"Song","artist":"Artist","duration":0},{"id":"wrong","title":"Song","artist":"Another Artist","duration":200}]}"""
        val resolver = ModuleAudioStreamResolver(repository, object : AudioStreamResolver {
            override suspend fun resolve(track: PlaybackRequestTrack) =
                Result.success(PlaybackAudioStream("https://original.example/audio", "audio/mp4", track.durationMs, 128_000))
        })
        assertEquals("https://original.example/audio", resolver.resolve(request).getOrThrow().url)
        assertTrue(scripts.calls.all { it.first == "searchTracks" })
    }

    @Test fun rejectsWrongRecordingAndExpiredGrantsBeforeTryingTheNextSource() = runTest {
        val transport = FixtureTransport().apply {
            respond(source, """{"category:modules":[
                {"id":"wrong","name":"Wrong recording","download":"wrong.js"},
                {"id":"expired","name":"Expired grant","download":"expired.js"},
                {"id":"next","name":"Next source","download":"next.js"}
            ]}""")
            listOf("wrong", "expired", "next").forEach { respond("https://source.example/$it.js", it) }
        }
        val scripts = FixtureScripts().apply {
            manifest = moduleJson.decodeFromString("""{"settings":{"quality":{"defaultValue":"default"}}}""")
            responseFor = { export, arguments ->
                if (export == "searchTracks") {
                    """{"tracks":[{"id":"song","title":"Song","artist":"Artist","duration":200}]}"""
                } else when (quality(arguments)) {
                    "wrong" -> """{"streamUrl":"https://cdn.example/cover","track":{"id":"other-song"}}"""
                    "expired" -> """{"streamUrl":"https://cdn.example/expired","track":{"id":"song"},"expiresAt":1}"""
                    else -> """{"streamUrl":"https://cdn.example/current","track":{"id":"song"},"expiresAt":4102444800}"""
                }
            }
        }
        val repository = ModuleRepository(ModuleClient(transport, scripts), FixtureStore())
        repository.addSource(source)
        repository.preferences.value.modules.forEach { module ->
            val key = repository.preferences.value.key(module)
            repository.setEnabled(key, true)
            repository.saveSettings(key, mapOf("quality" to module.id))
        }
        val resolver = ModuleAudioStreamResolver(repository, object : AudioStreamResolver {
            override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> =
                error("The next enabled source offers the requested recording")
        })

        assertEquals("https://cdn.example/current", resolver.resolve(request).getOrThrow().url)
        assertEquals(listOf("wrong", "expired", "next"), scripts.calls.filter { it.first == "getTrackStreamUrl" }.map { quality(it.second) })
        val wrong = repository.preferences.value.modules.first()
        val explicit = ModuleTrack(repository.preferences.value.key(wrong), wrong.name, ModuleSearchResult(id = "song")).playbackRequest()
        assertTrue(resolver.resolve(explicit).isFailure)
    }

    @Test fun decoderRecoveryRejectsTheFailedGrantAndTriesTheNextExactRecording() = runTest {
        val transport = FixtureTransport().apply {
            respond(source, """{"category:modules":[
                {"id":"primary","name":"Primary","download":"primary.js"},
                {"id":"cover","name":"Different version","download":"cover.js"},
                {"id":"fallback","name":"Fallback","download":"fallback.js"}
            ]}""")
            listOf("primary", "cover", "fallback").forEach { respond("https://source.example/$it.js", it) }
        }
        val scripts = FixtureScripts().apply {
            manifest = moduleJson.decodeFromString("""{"settings":{"quality":{"defaultValue":"default"}}}""")
            responseFor = { export, arguments ->
                val provider = quality(arguments)
                when {
                    export == "searchTracks" && provider == "cover" ->
                        """{"tracks":[{"id":"live","title":"Song (Live)","artist":"Artist","duration":200}]}"""
                    export == "searchTracks" ->
                        """{"tracks":[{"id":"song","title":"Song","artist":"Artist","duration":200}]}"""
                    else -> """{"streamUrl":"https://cdn.example/$provider.mp3","track":{"id":"song"}}"""
                }
            }
        }
        val repository = ModuleRepository(ModuleClient(transport, scripts), FixtureStore())
        repository.addSource(source)
        for (module in repository.preferences.value.modules) {
            val key = repository.preferences.value.key(module)
            repository.setEnabled(key, true)
            repository.saveSettings(key, mapOf("quality" to module.id))
        }
        val resolver = ModuleAudioStreamResolver(repository, object : AudioStreamResolver {
            override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> =
                error("Both exact versions are available through approved modules")
        })
        val failed = resolver.resolve(request).getOrThrow()
        assertEquals("https://cdn.example/primary.mp3", failed.url)
        scripts.calls.clear()

        val recovered = resolver.resolveAfterFailure(request, failed).getOrThrow()
        assertEquals("https://cdn.example/fallback.mp3", recovered.url)
        assertEquals(listOf("primary", "fallback"), scripts.calls.filter { it.first == "getTrackStreamUrl" }.map { quality(it.second) })
    }

    @Test fun decoderRecoveryConsultsTheOriginalResolverWhenNoAddonsAreEnabledAndRejectsRepeatedUrl() = runTest {
        var calls = 0
        var originalUrl = "https://original.example/audio"
        val repository = ModuleRepository(ModuleClient(FixtureTransport(), FixtureScripts()), FixtureStore())
        val resolver = ModuleAudioStreamResolver(repository, object : AudioStreamResolver {
            override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> {
                calls++
                assertEquals(this@ModulePreferredPlaybackTest.request, track)
                return Result.success(PlaybackAudioStream(originalUrl, "audio/mp4", track.durationMs, 128_000))
            }
        })
        val failed = PlaybackAudioStream("https://preferred.example/audio", "audio/flac", 200_000, 0)
        assertEquals(originalUrl, resolver.resolveAfterFailure(request, failed).getOrThrow().url)
        originalUrl = failed.url
        assertTrue(resolver.resolveAfterFailure(request, failed).isFailure)
        assertTrue(resolver.resolveAfterFailure(request.copy(providerId = "spine:explicit"), failed).isFailure)
        assertEquals(2, calls)
    }

    @Test fun recordingIdentityRequiresTitleArtistAndCompatibleDuration() {
        val exact = ModuleSearchResult(id = "song", title = "SONG", artist = "Artist & Guest", duration = 200)
        assertTrue(exact.matches(request))
        assertTrue(exact.copy(title = "Song (feat. Guest)").matches(request))
        assertFalse(exact.copy(duration = 0).matches(request))
        assertFalse(exact.matches(request.copy(durationMs = null)))
        assertFalse(exact.matches(request.copy(artists = emptyList())))
        assertFalse(exact.copy(artist = "").matches(request))
        assertFalse(exact.copy(artist = "Another Artist").matches(request))
        assertFalse(exact.copy(id = "").matches(request))
        assertTrue(exact.copy(duration = 205).matches(request))
        assertFalse(exact.copy(duration = 206).matches(request))
        assertFalse(exact.copy(title = "Song Remix").matches(request))
        assertFalse(exact.copy(artist = "Another Artist").matches(request.copy(artists = listOf("Artist & Guest"))))
        assertFalse(exact.copy(artist = "Artist2").matches(request))
        assertFalse(exact.copy(duration = 211).matches(request))
        assertFalse(exact.matches(request.copy(title = "")))
    }

    @Test fun nativeProviderSubstitutionRequiresCorroboratingMetadata() {
        fun matches(title: String = "Song", artists: List<String> = listOf("Artist"), seconds: Int? = 200,
                    expected: Long? = 200_000L, wantedArtists: List<String> = listOf("Artist")) =
            matchesRecordingIdentity("Song", wantedArtists, expected, title, artists, seconds)
        assertTrue(matches())
        assertTrue(matches(seconds = 205))
        assertFalse(matches(seconds = 206))
        assertFalse(matches(seconds = null))
        assertFalse(matches(seconds = 0))
        assertFalse(matches(expected = null))
        assertFalse(matches(wantedArtists = emptyList()))
        assertFalse(matches(artists = emptyList()))
        assertFalse(matches(artists = listOf("Another Artist")))
        assertFalse(matches(title = "Song Extended"))
        assertFalse(matches(title = "Song (Live)"))
    }

    @Test fun aSharedGuestOrArtistNameFragmentCannotIdentifyTheRecording() {
        fun matches(wanted: List<String>, candidate: String) =
            matchesRecordingIdentity("Song", wanted, 200_000L, "Song", listOf(candidate), 200)

        assertFalse(matches(listOf("Artist", "Guest"), "Cover Artist feat. Guest"))
        assertFalse(matches(listOf("Artist & Guest"), "Cover Artist & Guest"))
        assertFalse(matches(listOf("Artist & Guest"), "Artist & Different Guest"))
        assertFalse(matches(listOf("AC/DC"), "AC/Other"))
        assertTrue(matches(listOf("AC/DC"), "AC/DC & Guest"))
        assertTrue(matches(listOf("Artist", "Guest"), "Artist feat. Guest"))
    }

    @Test fun matchesAndroidUnicodeAccentAndCompatibilityNormalization() {
        val request = request.copy(title = "Café", artists = listOf("Rós"))
        assertTrue(ModuleSearchResult(id = "song", title = "Cafe", artist = "Ros", duration = 200).matches(request))
        assertTrue(ModuleSearchResult(id = "song", title = "Ｃａｆｅ", artist = "Ｒｏｓ", duration = 200).matches(request))
        assertTrue(ModuleSearchResult(id = "song", title = "Cafe\u0301", artist = "Ro\u0301s", duration = 200).matches(request))
    }
}
