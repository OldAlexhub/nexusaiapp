package com.nexus_life_ai

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.URI
import java.util.ArrayDeque
import java.util.concurrent.CancellationException
import java.util.concurrent.Executors
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit

class OAuthLoopbackTest {
    private val state = "state-fixture"
    private val target = "/auth/callback?state=$state&code=code-fixture&client_id=oaiapp_fixture"
    private fun request(port: Int, path: String = target, host: String = "127.0.0.1:$port") =
        "GET $path HTTP/1.1\r\nHost: $host\r\nUser-Agent: Browser fixture\r\n\r\n"

    private class BrowserSocket(text: String = "", val abortRead: Boolean = false,
        val abortWrite: Boolean = false, val abortClose: Boolean = false) : Socket() {
        val input = ByteArrayInputStream(text.toByteArray())
        val output = ByteArrayOutputStream()
        override fun getInputStream(): InputStream {
            if (abortRead) throw SocketException("Software caused connection abort")
            return input
        }
        override fun getOutputStream(): OutputStream {
            if (abortWrite) throw SocketException("Software caused connection abort")
            return output
        }
        override fun close() { if (abortClose) throw SocketException("Software caused connection abort") }
    }
    private class BrowserConnections(var abortAccept: Boolean = false) :
        ServerSocket(0, 8, InetAddress.getByName("127.0.0.1")) {
        val clients = ArrayDeque<Socket>()
        override fun accept(): Socket {
            if (abortAccept) { abortAccept = false; throw SocketException("Software caused connection abort") }
            return clients.poll() ?: throw SocketTimeoutException("No further fixture callbacks")
        }
    }

    @Test fun approvalSurvivesBrowserResponseAndCloseAbort() {
        BrowserConnections().use { server ->
            server.clients.add(BrowserSocket(request(server.localPort), abortWrite = true, abortClose = true))
            OAuthLoopback(state, server = server).use { listener ->
                val result = listener.awaitCallback()
                assertEquals("code-fixture", result.code)
                assertEquals("oaiapp_fixture", result.clientId)
            }
        }
    }

    @Test fun abortedAndEmptyBrowserPreconnectsDoNotEndSignIn() {
        BrowserConnections(abortAccept = true).use { server ->
            server.clients.add(BrowserSocket())
            server.clients.add(BrowserSocket(abortRead = true))
            server.clients.add(BrowserSocket(request(server.localPort)))
            OAuthLoopback(state, server = server).use { assertEquals("code-fixture", it.awaitCallback().code) }
        }
    }

    @Test fun unrelatedMalformedAndUntrustedRequestsCannotCompleteSignIn() {
        BrowserConnections().use { server ->
            val rejected = listOf(
                request(server.localPort, "/favicon.ico"),
                request(server.localPort, target.replace(state, "wrong-state")),
                request(server.localPort, target + "&state=$state"),
                request(server.localPort, target + "&code=another-code"),
                request(server.localPort, "/auth/callback?state=%ZZ&code=code-fixture"),
                request(server.localPort, host = "untrusted.example"),
                request(server.localPort, "http://untrusted.example$target"),
                request(server.localPort).replace("GET ", "POST "),
                "GET $target HTTP/1.1\r\nHost: 127.0.0.1:${server.localPort}\r\n",
                request(server.localPort, "/auth/callback?state=$state"),
                request(server.localPort, target + "&error=access_denied"),
                request(server.localPort).replace("\r\n\r\n", "\r\nLarge: ${"a".repeat(17000)}\r\n\r\n"),
            )
            rejected.forEach { server.clients.add(BrowserSocket(it)) }
            val last = BrowserSocket(request(server.localPort))
            server.clients.add(last)
            OAuthLoopback(state, server = server).use { assertEquals("code-fixture", it.awaitCallback().code) }
            assertTrue(server.clients.isEmpty())
            assertTrue(last.output.toString().startsWith("HTTP/1.1 200"))
            assertFalse(last.output.toString().contains("code-fixture"))
            assertFalse(last.output.toString().contains(state))
        }
    }

    @Test fun stateCheckedOAuthDenialHasNoAuthorizationCode() {
        BrowserConnections().use { server ->
            server.clients.add(BrowserSocket(request(server.localPort, "/auth/callback?state=$state&error=access_denied")))
            OAuthLoopback(state, server = server).use {
                val result = it.awaitCallback()
                assertNull(result.code)
                assertEquals("access_denied", result.error)
            }
        }
    }

    @Test fun returningAccountMayOmitClientIdAndEncodedValuesAreDecoded() {
        BrowserConnections().use { server ->
            server.clients.add(BrowserSocket(request(server.localPort, "/auth/callback?state=$state&code=fixture%2Bcode%3D&scope=openid+email")))
            OAuthLoopback(state, server = server).use {
                val result = it.awaitCallback()
                assertEquals("fixture+code=", result.code)
                assertNull(result.clientId)
            }
        }
    }

    @Test fun realBrowserCallbackWorksAfterAnIdlePreconnect() {
        OAuthLoopback(state, timeoutMillis = 5000, connectionTimeoutMillis = 100).use { listener ->
            val executor = Executors.newSingleThreadExecutor()
            try {
                val result = executor.submit<OAuthLoopback.Result> { listener.awaitCallback() }
                val port = URI(listener.redirectUri).port
                Socket("127.0.0.1", port).use { idle ->
                    Socket("127.0.0.1", port).use { browser ->
                        browser.soTimeout = 4000
                        browser.getOutputStream().write(request(port).toByteArray())
                        browser.getOutputStream().flush()
                        val response = browser.getInputStream().bufferedReader().readText()
                        assertTrue(response.startsWith("HTTP/1.1 200"))
                        assertFalse(idle.isClosed)
                    }
                    assertEquals("code-fixture", result.get(4, TimeUnit.SECONDS).code)
                }
            } finally { executor.shutdownNow() }
        }
    }

    @Test fun missingCallbackTimesOutWithoutHanging() {
        OAuthLoopback(state, timeoutMillis = 50).use { listener ->
            assertThrows(SocketTimeoutException::class.java) { listener.awaitCallback() }
        }
    }

    @Test fun cancelUnblocksWaitingListener() {
        val listener = OAuthLoopback(state)
        val executor = Executors.newSingleThreadExecutor()
        try {
            val result = executor.submit<OAuthLoopback.Result> { listener.awaitCallback() }
            listener.close()
            val failure = assertThrows(ExecutionException::class.java) { result.get(2, TimeUnit.SECONDS) }
            assertTrue(failure.cause is CancellationException)
        } finally { listener.close(); executor.shutdownNow() }
    }
}
