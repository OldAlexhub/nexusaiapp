package com.nexus_life_ai

import java.io.BufferedInputStream
import java.io.Closeable
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.URI
import java.net.URLDecoder
import java.security.MessageDigest
import java.util.concurrent.CancellationException
import java.util.concurrent.TimeUnit

/** The browser response is best effort; a verified callback must survive a disconnected browser. */
internal class OAuthLoopback(
    private val expectedState: String,
    private val timeoutMillis: Long = 300_000,
    private val connectionTimeoutMillis: Int = 3_000,
    private val server: ServerSocket = ServerSocket(0, 8, InetAddress.getByName("127.0.0.1")),
) : Closeable {
    data class Result(val code: String?, val clientId: String?, val error: String?)
    val redirectUri = "http://127.0.0.1:${server.localPort}/auth/callback"
    @Volatile private var closed = false
    @Volatile private var client: Socket? = null

    fun awaitCallback(): Result {
        val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(timeoutMillis)
        var acceptFailures = 0
        while (!closed) {
            val socket = try {
                server.soTimeout = remaining(deadline)
                server.accept()
            } catch (e: SocketException) {
                if (closed || server.isClosed) throw cancelled()
                // Android may abort a speculative browser connection before accept completes.
                if (++acceptFailures > 3) throw IOException("The local sign-in listener could not accept the browser connection", e)
                continue
            }
            acceptFailures = 0
            client = socket
            try {
                if (closed) throw cancelled()
                val readDeadline = minOf(deadline, System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(connectionTimeoutMillis.toLong()))
                val result = readCallback(socket, readDeadline)
                // Keep the result before writing/closing: either operation can fail after approval.
                respond(socket, result != null)
                if (closed) throw cancelled()
                if (result != null) return result
            } catch (e: IOException) {
                if (closed) throw cancelled()
                // Empty preconnects, reset sockets and incomplete headers are not OAuth failures.
            } catch (_: IllegalArgumentException) {
                respond(socket, false)
            } finally {
                runCatching { socket.close() }
                client = null
            }
        }
        throw cancelled()
    }

    private fun readCallback(socket: Socket, deadline: Long): Result? {
        val input = BufferedInputStream(socket.getInputStream())
        var bytes = 0
        fun line(): String? {
            val text = StringBuilder()
            while (true) {
                socket.soTimeout = remaining(deadline)
                val next = input.read()
                if (next < 0) return null
                require(++bytes <= 16_384) { "Callback headers exceeded limit" }
                if (next == 10) return text.toString().removeSuffix("\r")
                require(next == 13 || next in 32..126) { "Invalid callback headers" }
                text.append(next.toChar())
            }
        }
        val request = line()?.split(' ') ?: return null
        if (request.size != 3 || request[0] != "GET" || request[2] !in listOf("HTTP/1.1", "HTTP/1.0")) return null
        val uri = URI.create(request[1])
        if (uri.isAbsolute || uri.rawAuthority != null || uri.rawPath != "/auth/callback" || uri.rawFragment != null) return null
        var host: String? = null
        var complete = false
        for (i in 0 until 64) {
            val header = line() ?: return null
            if (header.isEmpty()) { complete = true; break }
            val split = header.indexOf(':')
            require(split > 0) { "Invalid callback header" }
            if (header.substring(0, split).equals("host", true)) {
                require(host == null) { "Duplicate callback host" }
                host = header.substring(split + 1).trim()
            }
        }
        if (!complete || host != "127.0.0.1:${server.localPort}") return null
        val parameters = mutableMapOf<String, String>()
        for (part in (uri.rawQuery ?: return null).split('&')) {
            val pair = part.split('=', limit = 2)
            val key = URLDecoder.decode(pair[0], "UTF-8")
            val value = URLDecoder.decode(pair.getOrElse(1) { "" }, "UTF-8")
            require(parameters.put(key, value) == null) { "Duplicate callback parameter" }
        }
        val state = parameters["state"] ?: return null
        if (!MessageDigest.isEqual(expectedState.toByteArray(Charsets.UTF_8), state.toByteArray(Charsets.UTF_8))) return null
        val code = parameters["code"]?.takeIf { it.isNotBlank() }
        val error = parameters["error"]?.takeIf { it.isNotBlank() }
        if ((code == null) == (error == null)) return null
        return Result(code, parameters["client_id"], error)
    }

    private fun respond(socket: Socket, accepted: Boolean) {
        // Never reflect the callback URI, code, state, identity or server error into this page.
        val message = if (accepted) "Approval received. Return to Nexus Life AI to finish connecting."
                      else "Waiting for a valid Nexus Life AI sign-in. Return to the sign-in page."
        val body = message.toByteArray(Charsets.UTF_8)
        runCatching {
            val output = socket.getOutputStream()
            output.write(("HTTP/1.1 ${if (accepted) "200 OK" else "400 Bad Request"}\r\n" +
                "Content-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\n" +
                "Referrer-Policy: no-referrer\r\nConnection: close\r\nContent-Length: ${body.size}\r\n\r\n").toByteArray(Charsets.US_ASCII))
            output.write(body)
            output.flush()
        }
    }

    private fun remaining(deadline: Long): Int {
        val nanos = deadline - System.nanoTime()
        if (nanos <= 0) throw SocketTimeoutException("ChatGPT sign-in timed out. Choose Continue with ChatGPT to try again.")
        return TimeUnit.NANOSECONDS.toMillis(nanos).coerceIn(1, Int.MAX_VALUE.toLong()).toInt()
    }
    private fun cancelled() = CancellationException("ChatGPT sign-in was cancelled. Your saved account has not been removed.")
    override fun close() {
        closed = true
        runCatching { client?.close() }
        runCatching { server.close() }
    }
}
