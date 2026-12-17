package com.convx.music.utils

import com.convx.music.modules.isModuleAccessDenied
import com.music.spine.SpineModule
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.supervisorScope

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
