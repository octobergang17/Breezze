package com.convx.music.catalog.presentation

import com.convx.music.catalog.CatalogAlbumPage
import com.convx.music.catalog.CatalogArtistPage
import com.convx.music.catalog.CatalogEntry
import com.convx.music.catalog.CatalogError
import com.convx.music.catalog.CatalogHomePage
import com.convx.music.catalog.CatalogId
import com.convx.music.catalog.CatalogLibraryCollection
import com.convx.music.catalog.CatalogLibraryPage
import com.convx.music.catalog.CatalogPlaylistPage
import com.convx.music.catalog.CatalogResult
import com.convx.music.catalog.CatalogSection
import com.convx.music.catalog.CatalogSearchFilter
import com.convx.music.catalog.CatalogSearchPage
import com.convx.music.catalog.CatalogTrackPage
import com.convx.music.catalog.MusicCatalogRepository
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withContext
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class CatalogStateHolderTest {
    @Test
    fun loadMoreAppendsTheNextPageAndAdvancesTheCursor() = runTest {
        val repository = FakeCatalogRepository().apply {
            homePages[null] = CatalogResult.Success(page("home", "cursor-1", track("one")))
            homePages["cursor-1"] = CatalogResult.Success(page("home", null, track("two")))
        }
        val dispatcher = StandardTestDispatcher(testScheduler)
        val holder = CatalogStateHolder(repository, dispatcher, dispatcher)

        holder.loadHome()
        advanceUntilIdle()
        holder.loadMore()
        advanceUntilIdle()

        assertEquals(listOf("one", "two"), holder.state.value.sections.flatMap { it.entries }.map { it.id.value })
        assertNull(holder.state.value.continuationToken)
        assertFalse(holder.state.value.isLoadingMore)
        holder.close()
    }

    @Test
    fun rapidPaginationCallbacksClaimOneCursorBeforeDispatch() = runTest {
        val repository = FakeCatalogRepository().apply {
            homePages[null] = CatalogResult.Success(page("home", "cursor-1", track("one")))
            homePages["cursor-1"] = CatalogResult.Success(page("home", null, track("two")))
        }
        val dispatcher = StandardTestDispatcher(testScheduler)
        val holder = CatalogStateHolder(repository, dispatcher, dispatcher)
        holder.loadHome()
        advanceUntilIdle()

        holder.loadMore()
        assertTrue(holder.state.value.isLoadingMore)
        repeat(4) { holder.loadMore() }
        advanceUntilIdle()

        assertEquals(listOf(null, "cursor-1"), repository.homeRequests)
        assertEquals(listOf("one", "two"), holder.state.value.visibleEntries().map { it.id.value })
        assertFalse(holder.state.value.isLoadingMore)
        holder.close()
    }

    @Test
    fun openingLibraryClearsHomeCursorBeforeTheLibraryRequestRuns() = runTest {
        val library = CatalogLibraryCollection.PLAYLISTS
        val repository = FakeCatalogRepository().apply {
            homePages[null] = CatalogResult.Success(page("home", "home-cursor", track("one")))
            libraryPages[library] = CatalogResult.Success(CatalogLibraryPage(library, emptyList(), "library-cursor"))
        }
        val dispatcher = StandardTestDispatcher(testScheduler)
        val holder = CatalogStateHolder(repository, dispatcher, dispatcher)
        holder.loadHome()
        advanceUntilIdle()

        holder.loadLibrary(library)
        holder.loadMore()
        advanceUntilIdle()

        assertEquals(listOf(library), repository.libraryRequests)
        assertEquals("library-cursor", holder.state.value.continuationToken)
        holder.close()
    }

    @Test
    fun backAtRootDoesNotCancelPendingPagination() = runTest {
        val repository = FakeCatalogRepository().apply {
            homePages[null] = CatalogResult.Success(page("home", "cursor-1", track("one")))
            homePages["cursor-1"] = CatalogResult.Success(page("home", null, track("two")))
        }
        val dispatcher = StandardTestDispatcher(testScheduler)
        val holder = CatalogStateHolder(repository, dispatcher, dispatcher)
        holder.loadHome()
        advanceUntilIdle()
        holder.loadMore()
        holder.goBack()
        advanceUntilIdle()

        assertEquals(listOf("one", "two"), holder.state.value.visibleEntries().map { it.id.value })
        assertFalse(holder.state.value.isLoadingMore)
        assertNull(holder.state.value.continuationToken)
        holder.close()
    }

    @Test
    fun repeatedContinuationTokenStopsAutomaticPagination() = runTest {
        val repository = FakeCatalogRepository().apply {
            homePages[null] = CatalogResult.Success(page("home", "cursor-1", track("one")))
            homePages["cursor-1"] = CatalogResult.Success(page("home", "cursor-1", track("duplicate-page")))
        }
        val dispatcher = StandardTestDispatcher(testScheduler)
        val holder = CatalogStateHolder(repository, dispatcher, dispatcher)

        holder.loadHome()
        advanceUntilIdle()
        holder.loadMore()
        advanceUntilIdle()

        assertEquals(listOf("one"), holder.state.value.sections.flatMap { it.entries }.map { it.id.value })
        assertEquals("cursor-1", holder.state.value.continuationToken)
        assertTrue(holder.state.value.continuationError != null)
        assertFalse(holder.state.value.isLoadingMore)
        holder.close()
    }

    @Test
    fun failedDetailNavigationRestoresThePreviousPaginationLoader() = runTest {
        val repository = FakeCatalogRepository().apply {
            homePages[null] = CatalogResult.Success(page("home", "cursor-1", track("one")))
            homePages["cursor-1"] = CatalogResult.Success(page("home", null, track("two")))
        }
        val dispatcher = StandardTestDispatcher(testScheduler)
        val holder = CatalogStateHolder(repository, dispatcher, dispatcher)

        holder.loadHome()
        advanceUntilIdle()
        holder.openEntry(album("album"))
        advanceUntilIdle()
        holder.loadMore()
        advanceUntilIdle()

        assertTrue(holder.state.value.message != null)
        assertEquals(listOf("one", "two"), holder.state.value.sections.flatMap { it.entries }.map { it.id.value })
        assertNull(holder.state.value.continuationToken)
        holder.close()
    }

    @Test
    fun searchDebouncesAndTrimsTheSubmittedQuery() = runTest {
        val repository = FakeCatalogRepository()
        val dispatcher = StandardTestDispatcher(testScheduler)
        val holder = CatalogStateHolder(repository, dispatcher, dispatcher)

        holder.search("  jazz  ")
        advanceTimeBy(349)
        runCurrent()
        assertTrue(repository.searchQueries.isEmpty())

        advanceTimeBy(1)
        advanceUntilIdle()

        assertEquals(listOf("jazz"), repository.searchQueries)
        assertEquals("  jazz  ", holder.state.value.searchQuery)
        holder.close()
    }

    @Test
    fun submittingSearchImmediatelyCancelsThePendingQueryAndUsesTheSelectedCategory() = runTest {
        val repository = FakeCatalogRepository()
        val dispatcher = StandardTestDispatcher(testScheduler)
        val holder = CatalogStateHolder(repository, dispatcher, dispatcher)
        holder.search("old query")
        holder.search("radiohead", CatalogSearchFilter.ARTISTS, immediately = true)
        runCurrent()
        assertEquals(listOf("radiohead"), repository.searchQueries)
        assertEquals(listOf(CatalogSearchFilter.ARTISTS), repository.searchFilters)
        assertEquals(CatalogSearchFilter.ARTISTS, holder.state.value.searchFilter)
        holder.close()
    }

    @Test
    fun homeCombinesHighlightsWithProviderShelvesAndKeepsItsPagination() = runTest {
        val artworkUrl = "https://example.test/home.jpg"
        val repository = FakeCatalogRepository().apply {
            homePages[null] = CatalogResult.Success(
                page("recommendations", "next", track("personal")).copy(backgroundArtworkUrl = artworkUrl),
            )
            explorePage = CatalogResult.Success(page("new-releases", null, album("new-album")))
        }
        val dispatcher = StandardTestDispatcher(testScheduler)
        val holder = CatalogStateHolder(repository, dispatcher, dispatcher)
        holder.loadHome()
        advanceUntilIdle()
        assertEquals(listOf("new-album", "personal"), holder.state.value.sections.flatMap { it.entries }.map { it.id.value })
        assertEquals("next", holder.state.value.continuationToken)
        assertEquals(artworkUrl, holder.state.value.homeBackgroundArtworkUrl)

        holder.search("jazz", immediately = true)
        advanceUntilIdle()
        assertNull(holder.state.value.homeBackgroundArtworkUrl)
        holder.close()
    }

    @Test
    fun homeKeepsProviderChartsGenericAndLoadsListeningShelvesOnlyWhenRequested() = runTest {
        val latest = track("latest-play")
        val chartTitle = "Top songs in Canada"
        val savedPlaylist = CatalogEntry.Playlist(
            id = CatalogId(latest.id.providerId, "saved-playlist"),
            title = "Saved playlist",
            artworkUrls = emptyList(),
            description = null,
            trackCount = null,
            isEditable = true,
        )
        val repository = FakeCatalogRepository().apply {
            homePages[null] = CatalogResult.Success(page("home", null, track("provider-home")))
            chartsPage = CatalogResult.Success(CatalogHomePage(
                listOf(CatalogSection("charts-top-ca", chartTitle, listOf(track("charted")))),
            ))
            libraryPages[CatalogLibraryCollection.HISTORY] = CatalogResult.Success(CatalogLibraryPage(
                CatalogLibraryCollection.HISTORY, listOf(latest, latest, track("earlier-play")),
            ))
            libraryPages[CatalogLibraryCollection.PLAYLISTS] = CatalogResult.Success(CatalogLibraryPage(
                CatalogLibraryCollection.PLAYLISTS, listOf(savedPlaylist),
            ))
            val relatedTrack = track("related-recording")
            relatedPage = CatalogResult.Success(page("related", null, relatedTrack, relatedTrack))
        }
        val dispatcher = StandardTestDispatcher(testScheduler)
        val holder = CatalogStateHolder(repository, dispatcher, dispatcher)

        holder.loadHome()
        advanceUntilIdle()
        assertEquals(listOf(chartTitle, "Home"), holder.state.value.sections.map { it.title })
        assertTrue(repository.libraryRequests.isEmpty())
        assertTrue(repository.relatedSeeds.isEmpty())

        holder.loadHome(includeRecentActivity = true)
        advanceUntilIdle()
        val signedIn = holder.state.value.sections
        assertEquals(
            listOf(latest.id.value, "earlier-play"),
            signedIn.single { it.title == "Listen Again" }.entries.map { it.id.value },
        )
        val discovery = signedIn.single { it.title == "Daily Discover" }
        assertEquals("related-recording", discovery.entries.single().id.value)
        assertEquals("Because you listened to ${latest.title}", discovery.subtitle)
        assertEquals(savedPlaylist, signedIn.single { it.title == "Your Playlists" }.entries.single())
        assertEquals(listOf(latest.id), repository.relatedSeeds)
        assertEquals(
            setOf(CatalogLibraryCollection.HISTORY, CatalogLibraryCollection.PLAYLISTS),
            repository.libraryRequests.toSet(),
        )

        holder.loadHome()
        advanceUntilIdle()
        assertEquals(listOf(chartTitle, "Home"), holder.state.value.sections.map { it.title })
        assertEquals(2, repository.libraryRequests.size)
        holder.close()
    }

    @Test
    fun guestHomeIgnoresPersonalizedResponsesFromThePreviousSession() = runTest {
        val oldHistory = CompletableDeferred<CatalogResult<CatalogLibraryPage>>()
        val repository = FakeCatalogRepository().apply {
            homePages[null] = CatalogResult.Success(page("home", null, track("provider-home")))
            val trending = CatalogSection("charts-trending-global", "Trending worldwide", listOf(track("charted")))
            chartsPage = CatalogResult.Success(CatalogHomePage(listOf(trending)))
            pendingHistory = oldHistory
        }
        val dispatcher = StandardTestDispatcher(testScheduler)
        val holder = CatalogStateHolder(repository, dispatcher, dispatcher)

        holder.loadHome(includeRecentActivity = true)
        runCurrent()
        assertTrue(CatalogLibraryCollection.HISTORY in repository.libraryRequests)

        holder.loadHome()
        runCurrent()
        oldHistory.complete(CatalogResult.Success(CatalogLibraryPage(
            CatalogLibraryCollection.HISTORY, listOf(track("previous-listener")),
        )))
        advanceUntilIdle()

        assertEquals(listOf("Trending worldwide", "Home"), holder.state.value.sections.map { it.title })
        assertTrue(repository.relatedSeeds.isEmpty())
        holder.close()
    }

    private class FakeCatalogRepository : MusicCatalogRepository {
        val homePages = mutableMapOf<String?, CatalogResult<CatalogHomePage>>()
        val homeRequests = mutableListOf<String?>()
        val searchQueries = mutableListOf<String>()
        val searchFilters = mutableListOf<CatalogSearchFilter>()
        var explorePage: CatalogResult<CatalogHomePage> = failure()
        var chartsPage: CatalogResult<CatalogHomePage> = failure()
        var relatedPage: CatalogResult<CatalogHomePage> = failure()
        var pendingHistory: CompletableDeferred<CatalogResult<CatalogLibraryPage>>? = null
        val libraryPages = mutableMapOf<CatalogLibraryCollection, CatalogResult<CatalogLibraryPage>>()
        val libraryRequests = mutableListOf<CatalogLibraryCollection>()
        val relatedSeeds = mutableListOf<CatalogId>()

        override suspend fun home(continuationToken: String?): CatalogResult<CatalogHomePage> {
            homeRequests += continuationToken
            return homePages[continuationToken] ?: failure()
        }

        override suspend fun explore() = explorePage

        override suspend fun charts(continuationToken: String?) = chartsPage

        override suspend fun related(track: CatalogId): CatalogResult<CatalogHomePage> {
            relatedSeeds += track
            return relatedPage
        }

        override suspend fun browse(id: CatalogId, params: String?) = failure<CatalogHomePage>()

        override suspend fun search(
            query: String,
            filter: CatalogSearchFilter,
            continuationToken: String?,
        ): CatalogResult<CatalogSearchPage> {
            searchQueries += query
            searchFilters += filter
            return CatalogResult.Success(CatalogSearchPage(query, emptyList()))
        }

        override suspend fun playlist(id: CatalogId) = failure<CatalogPlaylistPage>()

        override suspend fun playlistContinuation(id: CatalogId, continuationToken: String) =
            failure<CatalogTrackPage>()

        override suspend fun album(id: CatalogId) = failure<CatalogAlbumPage>()

        override suspend fun artist(id: CatalogId) = failure<CatalogArtistPage>()

        override suspend fun library(
            collection: CatalogLibraryCollection,
            continuationToken: String?,
        ): CatalogResult<CatalogLibraryPage> {
            libraryRequests += collection
            if (collection == CatalogLibraryCollection.HISTORY) {
                pendingHistory?.let { pending -> return withContext(NonCancellable) { pending.await() } }
            }
            return libraryPages[collection] ?: failure()
        }

        private fun <T> failure(): CatalogResult<T> = CatalogResult.Failure(CatalogError.Unknown)
    }

    private companion object {
        fun page(sectionId: String, continuationToken: String?, vararg entries: CatalogEntry) = CatalogHomePage(
            sections = listOf(CatalogSection(sectionId, "Home", entries.toList())),
            continuationToken = continuationToken,
        )

        fun track(id: String) = CatalogEntry.Track(
            id = CatalogId("youtube-music", id),
            title = id,
            artworkUrls = emptyList(),
            artists = emptyList(),
            album = null,
            durationMillis = null,
            isExplicit = false,
            isVideo = false,
            isPlayable = true,
        )

        fun album(id: String) = CatalogEntry.Album(
            id = CatalogId("youtube-music", id),
            title = id,
            artworkUrls = emptyList(),
            artists = emptyList(),
            year = null,
            trackCount = null,
        )
    }
}
