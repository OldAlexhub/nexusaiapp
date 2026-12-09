package com.nexus_life_ai

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.util.UUID

/** Read a complete command response without depending on libadb's racy end-of-stream handling. */
internal object WatchCommandOutput {
  fun marker(): String = "NEXUS_DONE_" + UUID.randomUUID().toString().replace("-", "")

  fun command(command: String, marker: String): String = "$command; printf '\\n$marker\\n'"

  fun read(input: InputStream, marker: String, limit: Int = 1024 * 1024): String {
    val end = "\n$marker\n".toByteArray(Charsets.UTF_8)
    val output = ByteArrayOutputStream()
    val buffer = ByteArray(64 * 1024)
    var matched = 0
    while (true) {
      // Do not call available(): libadb throws if a short command has already closed its stream.
      val count = input.read(buffer)
      if (count < 0) throw IOException("Watch command ended without its completion marker")
      for (index in 0 until count) {
        val byte = buffer[index]
        output.write(byte.toInt())
        if (output.size() > limit) throw IOException("Watch command response exceeded its limit")
        matched = if (byte == end[matched]) matched + 1 else if (byte == end[0]) 1 else 0
        if (matched == end.size) {
          val bytes = output.toByteArray()
          return String(bytes, 0, bytes.size - end.size, Charsets.UTF_8)
        }
      }
    }
  }
}
