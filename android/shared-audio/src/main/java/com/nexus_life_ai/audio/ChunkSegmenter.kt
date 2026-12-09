package com.nexus_life_ai.audio

/**
 * Splits a continuous 16 kHz mono stream into spans for upload.
 *
 * - Quiet periods become one [Silent] span (metadata only unless [keepSilence]) of up to [maxSilentMs].
 * - Speech becomes [Speech] chunks that start [preRollMs] before the first word, are cut at the first
 *   pause of [cutPauseMs] after [minChunkMs], forced at [maxChunkMs], and closed early after
 *   [closeAfterSilenceMs] of quiet so a finished conversation is uploaded promptly.
 * Spans are contiguous: every sample belongs to exactly one span, so the day's timeline has no holes.
 * Pure Kotlin (no Android APIs) so the rules are unit-tested on the JVM.
 */
class ChunkSegmenter(
  private val minChunkMs: Int = 60000,
  private val maxChunkMs: Int = 180000,
  private val cutPauseMs: Int = 700,
  private val closeAfterSilenceMs: Int = 15000,
  private val maxSilentMs: Int = 600000,
  private val preRollMs: Int = 1000,
  var keepSilence: Boolean = false,
) {
  companion object { const val RATE = 16 /* samples per ms */ }

  sealed class Span {
    abstract val startSample: Long
    abstract val samples: Long
    abstract val silencedSamples: Long
    abstract val pcm: ShortArray?
    abstract val pcmLength: Int
  }
  class Silent(override val startSample: Long, override val samples: Long, override val silencedSamples: Long,
               override val pcm: ShortArray?, override val pcmLength: Int) : Span()
  class Speech(override val startSample: Long, override val samples: Long, val speechSamples: Long,
               override val silencedSamples: Long, override val pcm: ShortArray, override val pcmLength: Int) : Span() {
    val speechRatio get() = if (samples > 0) speechSamples.toDouble() / samples else 0.0
  }

  /** Samples consumed so far. */
  var position = 0L
    private set
  /** True while the current span contains speech. */
  var speaking = false
    private set
  private var start = 0L
  private var buffer = ShortArray(RATE * 1000 * 20)
  private var length = 0
  private val ring = ShortArray(RATE * 1000 * 6)
  private var ringCount = 0
  private var ringHead = 0
  private var speechSamples = 0L
  private var silencedSamples = 0L
  private var lastSpeechEnd = 0L

  private fun append(source: ShortArray, from: Int, count: Int) {
    if (length + count > buffer.size) buffer = buffer.copyOf(maxOf(buffer.size * 2, length + count))
    System.arraycopy(source, from, buffer, length, count)
    length += count
  }

  /** Copies the most recent [count] samples of the ring into the (empty) buffer. */
  private fun appendRingTail(count: Int) {
    var index = (ringHead - count + ring.size) % ring.size
    var remaining = count
    while (remaining > 0) {
      val run = minOf(remaining, ring.size - index)
      append(ring, index, run)
      index = (index + run) % ring.size
      remaining -= run
    }
  }

  private fun remember(frame: ShortArray, count: Int) {
    var from = 0
    while (from < count) {
      val run = minOf(count - from, ring.size - ringHead)
      System.arraycopy(frame, from, ring, ringHead, run)
      ringHead = (ringHead + run) % ring.size
      from += run
    }
    ringCount = minOf(ring.size, ringCount + count)
  }

  private fun takeSilent(end: Long, keepPcm: Int = length): Silent {
    val pcm = if (keepSilence && keepPcm > 0) buffer.copyOf(keepPcm) else null
    return Silent(start, end - start, minOf(silencedSamples, end - start), pcm, if (pcm != null) keepPcm else 0)
  }

  private fun reset(at: Long) {
    start = at
    length = 0
    speaking = false
    speechSamples = 0
    silencedSamples = 0
  }

  /** Consumes one frame and returns the spans it completed (usually none). */
  fun push(frame: ShortArray, count: Int, speech: Boolean, silenced: Boolean): List<Span> {
    val out = ArrayList<Span>(2)
    if (!speaking && speech) {
      val lead = position - start
      val pre = minOf(lead, (preRollMs * RATE).toLong(), ringCount.toLong()).toInt()
      if (lead - pre >= 5000L * RATE) {
        // Close the quiet period just before the pre-roll; speech starts a new span.
        out += takeSilent(position - pre, if (keepSilence) (length - pre).coerceAtLeast(0) else 0)
        reset(position - pre)
        appendRingTail(pre)
      } else if (!keepSilence) {
        // A short quiet lead-in stays with the speech so the timeline remains contiguous.
        length = 0
        appendRingTail(minOf(lead, ringCount.toLong()).toInt())
      }
      speaking = true
    }
    remember(frame, count)
    if (speaking || keepSilence) append(frame, 0, count)
    position += count
    if (speech) { speechSamples += count; lastSpeechEnd = position }
    if (silenced) silencedSamples += count
    val duration = (position - start) / RATE
    if (speaking) {
      val trailing = (position - lastSpeechEnd) / RATE
      if ((duration >= minChunkMs && trailing >= cutPauseMs) || duration >= maxChunkMs || trailing >= closeAfterSilenceMs) {
        out += Speech(start, position - start, speechSamples, silencedSamples, buffer.copyOf(length), length)
        reset(position)
      }
    } else if (duration >= (if (keepSilence) maxChunkMs else maxSilentMs)) {
      out += takeSilent(position)
      reset(position)
    }
    return out
  }

  /** Ends the stream (stop or pause) and returns the final partial span, if any. */
  fun flush(): Span? {
    if (position == start) return null
    val span: Span = if (speaking) Speech(start, position - start, speechSamples, silencedSamples, buffer.copyOf(length), length)
      else takeSilent(position)
    reset(position)
    return span
  }
}
