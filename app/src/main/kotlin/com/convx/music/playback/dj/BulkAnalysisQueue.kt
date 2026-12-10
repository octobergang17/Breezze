package com.convx.music.playback.dj

/** Tracks queued and in-flight identities without discarding submissions at worker handoff. */
internal class BulkAnalysisQueue<T>(private val identity: (T) -> String) {
    private val pending = ArrayDeque<T>()
    private val identities = mutableSetOf<String>()
    private var active: String? = null

    @Synchronized
    fun offer(targets: List<T>): Int {
        var added = 0
        for (target in targets) {
            if (identities.add(identity(target))) {
                pending.addLast(target)
                added++
            }
        }
        return added
    }

    @Synchronized
    fun poll(): T? {
        check(active == null) { "Finish the active analysis before polling" }
        return pending.removeFirstOrNull()?.also { active = identity(it) }
    }

    @Synchronized
    fun finish() {
        active?.let { identities.remove(it) }
        active = null
    }

    @Synchronized
    fun isEmpty(): Boolean = pending.isEmpty()

    @Synchronized
    fun clear() {
        pending.clear()
        identities.clear()
        // An in-flight job still owns its active track until completion.
        active?.let { identities.add(it) }
    }
}
