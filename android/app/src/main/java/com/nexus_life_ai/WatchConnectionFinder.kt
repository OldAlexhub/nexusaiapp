package com.nexus_life_ai

import java.io.DataInputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Fallback for a watch that paired successfully but does not advertise its connection service.
 * Checks ONLY that paired watch's known address, never the subnet. A TCP listener is accepted only
 * after the public ADB CNXN/STLS exchange; real TLS authentication and the watch check still follow.
 * No credentials, shell commands or APK bytes are sent by this discovery probe.
 * Protocol: https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/android14-release/protocol.txt
 */
internal object WatchConnectionFinder {
  private const val CNXN = 0x4e584e43
  private const val STLS = 0x534c5453

  internal fun ports(preferred: Int = 0, pairingPort: Int = 0): List<Int> = buildList {
    if (preferred in 1024..65535 && preferred != pairingPort) add(preferred)
    // Android's usual ephemeral range first, then remaining unprivileged ports.
    for (range in listOf(32768..60999, 61000..65535, 1024..32767)) {
      for (port in range) if (port != pairingPort && port != preferred) add(port)
    }
  }

  fun find(
    host: String,
    ports: List<Int> = ports(),
    timeoutMs: Long = 90_000,
    cancelled: () -> Boolean = { false },
    onProgress: (Int) -> Unit = {},
  ): Int? {
    if (ports.isEmpty() || cancelled()) return null
    // The host comes from successful pairing, not an address inferred from neighbouring devices.
    val address = InetAddress.getByName(host)
    val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(timeoutMs)
    val next = AtomicInteger()
    val completed = AtomicInteger()
    val result = AtomicInteger()
    val sockets = ConcurrentHashMap.newKeySet<Socket>()
    val count = minOf(48, ports.size)
    val workers = Executors.newFixedThreadPool(count) { task -> Thread(task, "NexusWatchDiscovery").apply { isDaemon = true } }
    val done = CountDownLatch(count)
    fun active() = result.get() == 0 && !cancelled() && System.nanoTime() < deadline && !Thread.currentThread().isInterrupted
    try {
      repeat(count) {
        workers.execute {
          try {
            while (active()) {
              val index = next.getAndIncrement()
              if (index >= ports.size) break
              val socket = Socket()
              sockets.add(socket)
              try {
                if (active() && probe(address, ports[index], socket) && active()) result.compareAndSet(0, ports[index])
              } finally {
                runCatching { socket.close() }
                sockets.remove(socket)
                completed.incrementAndGet()
              }
            }
          } finally { done.countDown() }
        }
      }
      var last = -1
      while (active()) {
        if (done.await(250, TimeUnit.MILLISECONDS)) break
        val percent = (completed.get() * 100 / ports.size).coerceIn(0, 100)
        if (percent != last) { last = percent; onProgress(percent) }
      }
      return result.get().takeIf { it > 0 }
    } finally {
      workers.shutdownNow()
      sockets.forEach { runCatching { it.close() } }
      done.await(2, TimeUnit.SECONDS)
    }
  }

  private fun probe(address: InetAddress, port: Int, socket: Socket): Boolean = try {
    socket.connect(InetSocketAddress(address, port), 150)
    socket.soTimeout = 900
    val payload = "host::\u0000".toByteArray(Charsets.UTF_8)
    val header = ByteBuffer.allocate(24).order(ByteOrder.LITTLE_ENDIAN)
      .putInt(CNXN).putInt(0x01000001).putInt(1024 * 1024).putInt(payload.size)
      .putInt(payload.sumOf { it.toInt() and 255 }).putInt(CNXN.inv()).array()
    socket.getOutputStream().apply { write(header); write(payload); flush() }
    val response = ByteArray(24)
    DataInputStream(socket.getInputStream()).readFully(response)
    val reply = ByteBuffer.wrap(response).order(ByteOrder.LITTLE_ENDIAN)
    // The TLS request has no payload. Never accept arbitrary open ports or legacy unauthenticated ADB.
    reply.getInt(0) == STLS && reply.getInt(12) == 0 && reply.getInt(20) == STLS.inv()
  } catch (_: Exception) { false }
}
