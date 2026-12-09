package com.nexus_life_ai.audio

import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import java.io.File
import java.nio.ByteOrder
import java.security.MessageDigest

/** Encodes 16 kHz mono PCM16 into AAC-LC inside an M4A container (what the server archives). */
object AacWriter {
  const val SAMPLE_RATE = 16000
  const val MEDIA_TYPE = "audio/mp4"

  fun encode(pcm: ShortArray, length: Int, target: File, bitRate: Int = 48000) {
    val temporary = File(target.path + ".part")
    val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, SAMPLE_RATE, 1).apply {
      setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
      setInteger(MediaFormat.KEY_BIT_RATE, bitRate)
      setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384)
    }
    val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
    val muxer = MediaMuxer(temporary.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    var track = -1
    var started = false
    try {
      codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      codec.start()
      val info = MediaCodec.BufferInfo()
      var offset = 0
      var inputDone = false
      var outputDone = false
      while (!outputDone) {
        if (!inputDone) {
          val index = codec.dequeueInputBuffer(10000)
          if (index >= 0) {
            val buffer = codec.getInputBuffer(index)!!
            buffer.clear()
            val samples = minOf(buffer.capacity() / 2, length - offset)
            val pts = offset * 1_000_000L / SAMPLE_RATE
            if (samples <= 0) {
              codec.queueInputBuffer(index, 0, 0, pts, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              buffer.order(ByteOrder.nativeOrder()).asShortBuffer().put(pcm, offset, samples)
              codec.queueInputBuffer(index, 0, samples * 2, pts, 0)
              offset += samples
            }
          }
        }
        val out = codec.dequeueOutputBuffer(info, 10000)
        if (out == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          track = muxer.addTrack(codec.outputFormat)
          muxer.start()
          started = true
        } else if (out >= 0) {
          val buffer = codec.getOutputBuffer(out)!!
          if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0) info.size = 0
          if (info.size > 0 && started) {
            buffer.position(info.offset)
            buffer.limit(info.offset + info.size)
            muxer.writeSampleData(track, buffer, info)
          }
          codec.releaseOutputBuffer(out, false)
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
        }
      }
    } finally {
      runCatching { codec.stop() }
      codec.release()
      if (started) runCatching { muxer.stop() }
      runCatching { muxer.release() }
    }
    check(started && temporary.length() > 0) { "AAC encoder produced no audio" }
    if (target.exists()) target.delete()
    check(temporary.renameTo(target)) { "Could not finalize the recording file" }
  }

  fun sha256(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val buffer = ByteArray(65536)
      while (true) {
        val n = input.read(buffer)
        if (n < 0) break
        digest.update(buffer, 0, n)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }
}
