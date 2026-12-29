package com.convx.music.utils

import com.convx.music.modules.isModuleAccessDenied
import com.music.spine.SpineModule
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.supervisorScope
import kotlinx.coroutines.withTimeoutOrNull

/** Lookups overlap, but a fast secondary must never win ahead of a primary denial. */
internal suspend fun <T : Any> resolveInModuleOrder(
    enabledOrder: List<String>,
    indexes: List<Result<List<SpineModule>>>,
    isCurrent: (T) -> Boolean = { true },
    lookup: suspend (SpineModule) -> T?,
): T? = supervisorScope {
    val modules = indexes.flatMap { it.getOrNull().orEmpty() }.groupBy { it.id }
    val deniedIndex = indexes.firstNotNullOfOrNull { it.exceptionOrNull()?.takeIf { cause -> cause.isModuleAccessDenied } }
    // The Android settings identify modules by ID. A denied index may own a missing ID.
    val order = enabledOrder.distinct()
    val allowed = order.takeWhile { deniedIndex == null || it in modules }
    val jobs = allowed.flatMap { modules[it].orEmpty() }.map { module ->
        async { lookup(module) }
    }
    try {
        for (job in jobs) {
            try {
                job.await()?.takeIf(isCurrent)?.let { return@supervisorScope it }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                if (failure.isModuleAccessDenied) throw failure
            }
        }
        if (deniedIndex != null && allowed.size < order.size) throw deniedIndex
        null
    } finally {
        jobs.forEach { it.cancel() }
    }
}

/**
 * Fetch configured indexes concurrently, but start each module lookup as soon as its
 * index arrives. Results are still selected in the user's configured module order:
 * a slow unrelated index cannot delay a higher-priority module already discovered.
 */
internal suspend fun <T : Any> resolveFromModuleIndexes(
    enabledOrder: List<String>,
    sources: List<String>,
    fetchIndex: suspend (String) -> Result<List<SpineModule>>,
    isCurrent: (T) -> Boolean = { true },
    lookup: suspend (SpineModule) -> T?,
): T? = supervisorScope {
    val completed = Channel<Pair<Int, Result<List<SpineModule>>>>(sources.size.coerceAtLeast(1))
    val fetches = sources.distinct().mapIndexed { index, source ->
        async(Dispatchers.IO) {
            val result = try {
                withTimeoutOrNull(5_000L) { fetchIndex(source) }
                    ?: Result.success(emptyList())
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                Result.failure(failure)
            }
            completed.send(index to result)
        }
    }
    val modules = linkedMapOf<String, SpineModule>()
    val lookups = linkedMapOf<String, kotlinx.coroutines.Deferred<T?>>()
    var received = 0
    var denied: Throwable? = null

    suspend fun receiveIndex() {
        val (_, result) = completed.receive()
        received += 1
        result.onSuccess { found ->
            found.forEach { module ->
                modules.putIfAbsent(module.id, module)
                if (module.id in enabledOrder && module.id !in lookups) {
                    lookups[module.id] = async { lookup(module) }
                }
            }
        }.onFailure { failure ->
            if (failure.isModuleAccessDenied && denied == null) denied = failure
        }
    }

    try {
        for (id in enabledOrder.distinct()) {
            while (id !in lookups && received < fetches.size) receiveIndex()
            val job = lookups[id]
            if (job == null) {
                if (denied != null) throw denied!!
                continue
            }
            try {
                job.await()?.takeIf(isCurrent)?.let { return@supervisorScope it }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                if (failure.isModuleAccessDenied) throw failure
            }
        }
        null
    } finally {
        fetches.forEach { it.cancel() }
        lookups.values.forEach { it.cancel() }
        completed.close()
    }
}
