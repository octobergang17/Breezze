package com.music.innertube

import com.convx.music.playback.AudioStreamResolver
import com.convx.music.playback.PlaybackAudioStream
import com.convx.music.playback.PlaybackRequestTrack
import com.convx.music.playback.PlaybackSettingsRepository
import com.music.bitchord.data.settings.AudioQuality
import com.convx.music.account.MusicAccountRepository
import com.convx.music.catalog.MusicCatalogRepository
import com.convx.music.library.MusicLibraryRemoteDataSource
import com.convx.music.library.MusicPlaylistRemoteDataSource
import com.music.innertube.account.InnertubeMusicAccountRepository
import com.music.innertube.catalog.InnertubeMusicCatalogRepository
import com.music.innertube.library.InnertubeMusicLibraryDataSource
import com.music.innertube.library.InnertubeMusicPlaylistDataSource
import org.koin.core.module.dsl.bind
import org.koin.core.module.dsl.singleOf
import org.koin.dsl.module

fun innertubeDataModule(
    webPoTokenProvider: InnertubeWebPoTokenProvider = NoOpInnertubeWebPoTokenProvider,
    streamResolverDecorator: (AudioStreamResolver) -> AudioStreamResolver = { it },
) = module {
    single<InnertubeRepository> { YouTubeRepository() }
    single<InnertubeWebPoTokenProvider> { webPoTokenProvider }
    single {
        val settings = getOrNull<PlaybackSettingsRepository>()
        InnertubeAudioStreamResolver(get(), get()) { settings?.getSettings()?.streamQuality ?: AudioQuality.LOSSLESS }
    }
    single<AudioStreamResolver> {
        val resolver: AudioStreamResolver = if (NATIVE_YOUTUBE_DIRECT_MEDIA_ENABLED) get<InnertubeAudioStreamResolver>()
        else object : AudioStreamResolver {
            override suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream> =
                Result.failure(YouTubeNativeMediaUnavailable())
        }
        streamResolverDecorator(resolver)
    }
    singleOf(::InnertubeMusicCatalogRepository) { bind<MusicCatalogRepository>() }
    singleOf(::InnertubeMusicLibraryDataSource) { bind<MusicLibraryRemoteDataSource>() }
    singleOf(::InnertubeMusicPlaylistDataSource) { bind<MusicPlaylistRemoteDataSource>() }
    singleOf(::InnertubeMusicAccountRepository) { bind<MusicAccountRepository>() }
}
