package com.nexus_life_ai

import org.junit.Assert.*
import org.junit.Test
import java.io.DataInputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Real loopback sockets; no watch, LAN discovery, authentication or microphone access. */
class WatchConnectionFinderTest {
  private val loopback = InetAddress.getByName("127.0.0.1")

  private fun reply(command: Int = 0x534c5453, length: Int = 0, magic: Int = command.inv()): ByteArray =
    ByteBuffer.allocate(24).order(ByteOrder.LITTLE_ENDIAN)
      .putInt(command).putInt(0x01000000).putInt(0).putInt(length).putInt(0).putInt(magic).array()

  private fun readProbe(socket: Socket) {
    val input = DataInputStream(socket.getInputStream())
    val bytes = ByteArray(24).also { input.readFully(it) }
    val header = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
    assertEquals(0x4e584e43, header.getInt(0))
    assertEquals(0x01000001, header.getInt(4))
    assertEquals(7, header.getInt(12))
    assertEquals(0x4e584e43.inv(), header.getInt(20))
    val payload = ByteArray(7).also { input.readFully(it) }
    assertArrayEquals("host::\u0000".toByteArray(), payload)
  }

  private fun withListener(handler: (Socket) -> Unit, action: (Int) -> Unit) {
    ServerSocket(0, 1, loopback).use { server ->
      server.soTimeout = 5_000
      val worker = Executors.newSingleThreadExecutor { Thread(it, "FakeWatch").apply { isDaemon = true } }
      val task = worker.submit {
        server.accept().use { socket -> socket.soTimeout = 5_000; handler(socket) }
      }
      try { action(server.localPort); task.get(6, TimeUnit.SECONDS) }
      finally { server.close(); worker.shutdownNow() }
    }
  }

  @Test fun findsTlsConnectionFromFragmentedReplyWithoutSendingCredentials() {
    withListener({ socket ->
      readProbe(socket)
      val out = socket.getOutputStream()
      for (part in reply().toList().chunked(3)) { out.write(part.toByteArray()); out.flush() }
      // A discovery probe disconnects before TLS/authentication or shell commands.
      assertEquals(-1, socket.getInputStream().read())
    }) { port ->
      val closedPort = ServerSocket(0, 1, loopback).use { it.localPort }
      assertEquals(port, WatchConnectionFinder.find("127.0.0.1", listOf(closedPort, port), 3_000))
    }
  }

  @Test fun rejectsOrdinaryListenersLegacyAdbAndMalformedReplies() {
    for (response in listOf("HTTP/1.1 200 OK\r\n\r\nhello world".toByteArray(),
      reply(command = 0x48545541), reply(magic = 0), reply(length = 1))) {
      withListener({ socket -> readProbe(socket); socket.getOutputStream().write(response) }) { port ->
        assertNull(WatchConnectionFinder.find("127.0.0.1", listOf(port), 3_000))
      }
    }
  }

  @Test fun cancellationClosesAnUnresponsiveSocket() {
    val accepted = CountDownLatch(1)
    withListener({ socket ->
      readProbe(socket); accepted.countDown()
      assertEquals(-1, socket.getInputStream().read())
    }) { port ->
      val start = System.nanoTime()
      assertNull(WatchConnectionFinder.find("127.0.0.1", listOf(port), 10_000,
        cancelled = { accepted.count == 0L }))
      assertTrue(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start) < 4_000)
    }
  }

  @Test fun deadlineClosesAnUnresponsiveSocket() {
    withListener({ socket -> readProbe(socket); assertEquals(-1, socket.getInputStream().read()) }) { port ->
      val start = System.nanoTime()
      assertNull(WatchConnectionFinder.find("127.0.0.1", listOf(port), 400))
      assertTrue(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start) < 4_000)
    }
  }

  @Test fun cancelledOrEmptySearchDoesNotResolveAnyHost() {
    assertNull(WatchConnectionFinder.find("not-a-host.invalid", cancelled = { true }))
    assertNull(WatchConnectionFinder.find("not-a-host.invalid", emptyList()))
  }

  @Test fun prioritizesSavedPortAndExcludesPairingPortWithoutDuplicates() {
    val ports = WatchConnectionFinder.ports(preferred = 41234, pairingPort = 37123)
    assertEquals(41234, ports.first())
    assertEquals(32768, ports[1])
    assertEquals((1024..65535).toSet() - 37123, ports.toSet())
    assertEquals(ports.size, ports.toSet().size)
    assertFalse(WatchConnectionFinder.ports(preferred = 37123, pairingPort = 37123).contains(37123))
  }
}
