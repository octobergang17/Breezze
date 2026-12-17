package com.convx.music.viewmodels

/** Invalidates private Home results when the persisted listener or channel changes. */
internal class HomeAccountScope {
    class Listener(val cookie: String?, val channelId: String?)

    private var listener: Listener? = null

    @Synchronized
    fun select(cookie: String?, channelId: String?, clear: () -> Unit): Listener {
        val current = listener
        if (current != null && current.cookie == cookie && current.channelId == channelId) return current
        return Listener(cookie, channelId).also {
            listener = it
            clear()
        }
    }

    @Synchronized
    fun publish(listener: Listener, update: () -> Unit) {
        if (this.listener === listener) update()
    }
}
