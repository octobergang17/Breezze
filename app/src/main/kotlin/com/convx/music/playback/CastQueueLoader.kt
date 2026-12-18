package com.convx.music.playback

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch

/**
 * BitChord CastPlayback's latest-load policy, confined to the Cast session's main scope.
 * The job is the request token. A resolver can return normally despite cancellation.
 */
internal class CastQueueLoader {
    private var pending: Job? = null

    fun cancel() {
        pending?.cancel()
        pending = null
    }

    fun <T> replace(
        scope: CoroutineScope,
        resolve: suspend () -> T,
        onFailure: (Exception) -> Unit,
        publish: (T) -> Unit,
    ) {
        cancel()
        val job = scope.launch(start = CoroutineStart.LAZY) {
            try {
                val result = resolve()
                ensureActive()
                publish(result)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                ensureActive()
                onFailure(failure)
            }
        }
        pending = job
        job.start()
    }
}
