package com.convx.music.playback

/** Provider-independent playable audio source returned by a playback resolver. */
data class PlaybackAudioStream(
    val url: String,
    val mimeType: String,
    val durationMs: Long?,
    val bitrate: Int,
)

/** Resolves a provider track into a stream that the platform audio engine can play. */
interface AudioStreamResolver {
    suspend fun resolve(track: PlaybackRequestTrack): Result<PlaybackAudioStream>

    /** Optional same-recording recovery after a decoder rejects a resolved stream.
     * Hosts must bound retries; explicit provider identities must not be substituted.
     */
    suspend fun resolveAfterFailure(track: PlaybackRequestTrack, failed: PlaybackAudioStream): Result<PlaybackAudioStream> =
        Result.failure(IllegalStateException("No alternate stream available"))
}
