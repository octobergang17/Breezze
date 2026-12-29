package com.convx.music.playback

internal data class CastHandoffDecision(
    val positionMs: Long?,
    val resumeLocalPlayback: Boolean,
)

/**
 * Adapts BitChord CastPlayback's receiver snapshot and explicit phone choice to
 * Convx's session callbacks. Only the active session can produce one handoff.
 */
internal class CastHandoffPolicy<S : Any> {
    var session: S? = null
        private set
    private var resumeHere = false
    private var snapshot: CastHandoffDecision? = null
    private var recordingId: String? = null

    fun attach(active: S) {
        clear()
        session = active
    }

    fun clear() {
        session = null
        resumeHere = false
        snapshot = null
        recordingId = null
    }

    fun requestDisconnect(current: S?, resumeOnPhone: Boolean): Boolean {
        if (current == null || current !== session || snapshot != null) return false
        resumeHere = resumeOnPhone
        return true
    }

    fun capture(ending: S, mediaId: String?, positionMs: Long, playing: Boolean) {
        if (ending !== session || snapshot != null) return
        recordingId = mediaId?.takeIf { it.isNotBlank() }
        val position = positionMs.takeIf { it >= 0 }
        snapshot = CastHandoffDecision(position, resumeHere && playing && position != null)
    }

    /** A stale callback cannot tear down another receiver. A missing clock must not rewind. */
    fun finish(ended: S, localMediaId: String?, successful: Boolean): CastHandoffDecision? {
        if (ended !== session) return null
        val result = snapshot?.takeIf { recordingId != null && recordingId == localMediaId }
        clear()
        return CastHandoffDecision(result?.positionMs, successful && result?.resumeLocalPlayback == true)
    }
}

/**
 * Keeps a phone-selected track authoritative while Cast is still reporting the old queue.
 * The first status for the requested recording confirms the replacement; stale old-queue
 * transitions are ignored without consuming the pending selection.
 */
internal class CastSelectionGuard {
    private var pendingMediaId: String? = null

    fun begin(mediaId: String) {
        pendingMediaId = mediaId
    }

    fun accepts(mediaId: String?): Boolean {
        val pending = pendingMediaId ?: return true
        if (mediaId != pending) return false
        pendingMediaId = null
        return true
    }

    fun cancel(mediaId: String? = null): Boolean {
        if (mediaId != null && pendingMediaId != mediaId) return false
        if (pendingMediaId == null) return false
        pendingMediaId = null
        return true
    }
}

/** A resumed receiver owns its current selection. A fresh queue is loaded from the phone. */
internal class CastQueueCursor {
    private var lastItem: Int? = null
    private var reconcileFirst = false

    fun reset(resumed: Boolean = false, baseline: Int? = null) {
        lastItem = baseline
        reconcileFirst = resumed
    }

    fun changed(item: Int, mediaId: String?): Boolean {
        // Cast sometimes reports the item before the queue metadata arrives.
        if (item <= 0 || mediaId.isNullOrBlank() || item == lastItem) return false
        val sync = reconcileFirst || lastItem != null
        lastItem = item
        reconcileFirst = false
        return sync
    }
}
