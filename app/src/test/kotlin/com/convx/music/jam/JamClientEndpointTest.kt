package com.convx.music.jam

import com.sun.net.httpserver.HttpServer
import kotlinx.coroutines.runBlocking
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.junit.Assert.assertEquals
import org.junit.Test
import java.net.InetSocketAddress
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class JamClientEndpointTest {
    @Test
    fun restAndSocketRequestsDeclineEndpointRedirects() {
        val redirected = AtomicInteger()
        val endpoint = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val baseUrl = "http://127.0.0.1:${endpoint.address.port}"
        endpoint.createContext("/redirected") { exchange ->
            redirected.incrementAndGet()
            exchange.sendResponseHeaders(204, -1)
            exchange.close()
        }
        endpoint.createContext("/") { exchange ->
            exchange.responseHeaders.add("Location", "$baseUrl/redirected")
            exchange.sendResponseHeaders(307, -1)
            exchange.close()
        }
        endpoint.start()
        try {
            val client = JamClient()
            runBlocking { client.warm(baseUrl) }
            val rejectionStatus = CompletableFuture<Int>()
            val socket = client.open(baseUrl, "AB12CD", "test-token", object : WebSocketListener() {
                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    rejectionStatus.complete(response?.code ?: -1)
                }
            })
            try {
                assertEquals(307, rejectionStatus.get(5, TimeUnit.SECONDS))
                assertEquals(0, redirected.get())
            } finally {
                socket.cancel()
            }
        } finally {
            endpoint.stop(0)
        }
    }
}
