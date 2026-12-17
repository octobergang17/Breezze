/**
 * Convx Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.convx.music.ui.screens.wrapped

import androidx.room.withTransaction
import com.convx.music.db.MusicDatabase
import com.convx.music.db.entities.Playlist
import com.convx.music.db.entities.PlaylistEntity
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import timber.log.Timber
import java.time.LocalDate
import java.time.LocalDateTime

sealed class PlaylistCreationState {
    object Idle : PlaylistCreationState()
    object Creating : PlaylistCreationState()
    object Success : PlaylistCreationState()
}

class WrappedManager(private val database: MusicDatabase) {
    private val scope = CoroutineScope(Dispatchers.Main + SupervisorJob())
    private val preparation = Mutex()
    private val _state = MutableStateFlow(WrappedState())
    val state = _state.asStateFlow()

    fun createPlaylist() {
        val recap = _state.value
        val year = recap.year ?: return
        if (recap.topSongs.isEmpty() || recap.playlistCreationState != PlaylistCreationState.Idle) return
        _state.update { it.copy(playlistCreationState = PlaylistCreationState.Creating) }
        scope.launch {
            try {
                val period = RecapPeriod(year)
                val songs = withContext(Dispatchers.IO) {
                    database.mostPlayedSongsStats(
                        period.startTimestamp - 1,
                        toTimeStamp = period.endTimestampExclusive - 1,
                        limit = -1,
                    ).first()
                }
                check(songs.isNotEmpty())
                val playlist = PlaylistEntity(
                    name = "Breezze Recap $year",
                    bookmarkedAt = LocalDateTime.now(),
                    isLocal = true,
                )
                database.withTransaction {
                    insert(playlist)
                    addSongToPlaylist(Playlist(playlist, 0, emptyList()), songs.map { it.id })
                }
                _state.update {
                    if (it.year == year) it.copy(playlistCreationState = PlaylistCreationState.Success) else it
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                Timber.tag("WrappedManager").e(error, "Error saving recap playlist")
                _state.update {
                    if (it.year == year) it.copy(playlistCreationState = PlaylistCreationState.Idle) else it
                }
            }
        }
    }

    suspend fun prepare() = preparation.withLock {
        val period = RecapPeriod.forDate(LocalDate.now())
        _state.update { if (it.year == period.year) it else WrappedState(year = period.year) }
        // Ranking queries also serve rolling stats and use an exclusive lower bound.
        val rankingStart = period.startTimestamp - 1
        val endInclusive = period.endTimestampExclusive - 1
        try {
            val snapshot = database.delegate.withTransaction {
                val songs = database.mostPlayedSongsStats(rankingStart, toTimeStamp = endInclusive, limit = 30).first()
                val artists = database.mostPlayedArtists(rankingStart, toTimeStamp = endInclusive, limit = 5).first()
                val albums = database.mostPlayedAlbums(rankingStart, toTimeStamp = endInclusive, limit = 5).first()
                WrappedState(
                    year = period.year,
                    totalMinutes = (database.getTotalPlayTimeInRange(period.startTimestamp, endInclusive).first() ?: 0L) / 60_000L,
                    topSongs = songs,
                    topArtists = artists,
                    top5Albums = albums,
                    topAlbum = albums.firstOrNull(),
                    uniqueSongCount = database.getUniqueSongCountInRange(period.startTimestamp, endInclusive).first(),
                    uniqueArtistCount = database.getUniqueArtistCountInRange(period.startTimestamp, endInclusive).first(),
                    totalAlbums = database.getUniqueAlbumCountInRange(period.startTimestamp, endInclusive).first(),
                    isDataReady = true,
                )
            }
            _state.update {
                snapshot.copy(
                    playlistCreationState = if (it.year == period.year) it.playlistCreationState else PlaylistCreationState.Idle,
                )
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            Timber.tag("WrappedManager").e(error, "Error preparing recap")
            _state.value = WrappedState(year = period.year, loadFailed = true)
        }
    }
}
