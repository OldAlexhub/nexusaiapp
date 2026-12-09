package com.nexus_life_ai

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.InputStream

class WatchCommandOutputTest {
  @Test fun returnsCompletedResponseWithoutReadingClosedStreamOrQueryingAvailable() {
    val bytes = ByteArrayInputStream("watch\n\nDONE\n".toByteArray())
    val input = object : InputStream() {
      override fun available(): Int = throw IOException("Stream closed.")
      override fun read(): Int = throw AssertionError("Use bulk reads")
      override fun read(b: ByteArray, off: Int, len: Int): Int {
        if (bytes.available() == 0) throw IOException("Stream closed.")
        return bytes.read(b, off, len)
      }
    }
    assertEquals("watch\n", WatchCommandOutput.read(input, "DONE"))
  }

  @Test fun acceptsFragmentedUtf8AndCompletionMarker() {
    val bytes = ByteArrayInputStream("ملخص\n\nDONE\n".toByteArray(Charsets.UTF_8))
    val input = object : InputStream() {
      override fun read(): Int = bytes.read()
      override fun read(b: ByteArray, off: Int, len: Int): Int = bytes.read(b, off, minOf(1, len))
    }
    assertEquals("ملخص\n", WatchCommandOutput.read(input, "DONE"))
  }

  @Test fun requiresCompleteMarkerEvenWhenOutputContainsSuccess() {
    assertThrows(IOException::class.java) {
      WatchCommandOutput.read(ByteArrayInputStream("Success\n\nDON".toByteArray()), "DONE")
    }
  }

  @Test fun preservesReadFailuresInsteadOfAcceptingTruncatedOutput() {
    val failure = IOException("Connection reset")
    val input = object : InputStream() { override fun read(): Int = throw failure }
    assertSame(failure, assertThrows(IOException::class.java) { WatchCommandOutput.read(input, "DONE") })
  }

  @Test fun boundsUnexpectedOutput() {
    assertThrows(IOException::class.java) {
      WatchCommandOutput.read(ByteArrayInputStream(ByteArray(65)), "DONE", 64)
    }
  }
}
