package com.nexus_life_ai

import com.nexus_life_ai.audio.ChunkSegmenter
import com.nexus_life_ai.audio.VoiceActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.sin

class ChunkSegmenterTest {
  private val frame = 320 // 20 ms at 16 kHz
  private val ms = ChunkSegmenter.RATE

  /** Feeds [millis] of frames whose speech flag comes from [speech] (time in ms since stream start). */
  private fun run(segmenter: ChunkSegmenter, millis: Int, speech: (Long) -> Boolean, valueOf: (Long) -> Short = { 0 }): List<ChunkSegmenter.Span> {
    val out = ArrayList<ChunkSegmenter.Span>()
    val buf = ShortArray(frame)
    var t = 0L
    while (t < millis) {
      for (i in 0 until frame) buf[i] = valueOf(segmenter.position + i)
      out += segmenter.push(buf, frame, speech(t), false)
      t += 20
    }
    segmenter.flush()?.let { out += it }
    return out
  }

  private fun assertContiguous(spans: List<ChunkSegmenter.Span>, total: Long) {
    var expected = 0L
    for (s in spans) { assertEquals("span starts where the previous ended", expected, s.startSample); expected += s.samples }
    assertEquals(total, expected)
  }

  @Test fun longSilenceIsCappedAndCarriesNoAudio() {
    val s = ChunkSegmenter()
    val spans = run(s, 25 * 60_000, { false })
    assertEquals(3, spans.size)
    assertTrue(spans.all { it is ChunkSegmenter.Silent && it.pcm == null })
    assertEquals(600_000L * ms, spans[0].samples)
    assertContiguous(spans, 25L * 60_000 * ms)
  }

  @Test fun speechStartsOneSecondBeforeOnsetAndClosesAfterQuiet() {
    val s = ChunkSegmenter()
    // 30 s quiet, 20 s speech, 40 s quiet.
    // Each sample holds the second it was recorded in, so the pre-roll's origin is checkable.
    val spans = run(s, 90_000, { it in 30_000 until 50_000 }, { (it / 16_000).toShort() })
    val speech = spans.filterIsInstance<ChunkSegmenter.Speech>()
    assertEquals(1, speech.size)
    assertEquals(29_000L * ms, speech[0].startSample)
    // Closed 15 s after the last speech frame (49.98 s) → ends at ~65 s, not at the 90 s stream end.
    assertEquals(65_000L * ms, speech[0].startSample + speech[0].samples)
    assertEquals(speech[0].samples.toInt(), speech[0].pcmLength)
    // Audio is the real pre-roll: the chunk opens with second 29 and second 30 begins 1 s in.
    assertEquals(29.toShort(), speech[0].pcm[0])
    assertEquals(30.toShort(), speech[0].pcm[16_000])
    assertContiguous(spans, 90_000L * ms)
  }

  @Test fun shortQuietLeadStaysWithSpeech() {
    val s = ChunkSegmenter()
    // A 3 s pause between two conversations: no 3 s silent span, the lead-in joins the next chunk.
    val spans = run(s, 40_000, { it < 2_000 || it >= 20_000 && it < 25_000 })
    val speech = spans.filterIsInstance<ChunkSegmenter.Speech>()
    assertEquals(2, speech.size)
    assertContiguous(spans, 40_000L * ms)
  }

  @Test fun cutsAtFirstPauseAfterMinimumAndForcesAtMaximum() {
    val s = ChunkSegmenter()
    // Talk continuously except a 1 s pause every 25 s, for 8 minutes.
    val spans = run(s, 480_000, { (it % 25_000) < 24_000 })
    val speech = spans.filterIsInstance<ChunkSegmenter.Speech>()
    // First cut: the 700 ms point of the pause at 74–75 s (first pause after 60 s).
    assertEquals(74_700L * ms, speech[0].samples)
    assertTrue(speech.all { it.samples <= 180_000L * ms })
    assertContiguous(spans, 480_000L * ms)

    val forced = ChunkSegmenter()
    val nonstop = run(forced, 400_000, { true })
    assertEquals(180_000L * ms, nonstop[0].samples)
    assertEquals(180_000L * ms, nonstop[1].samples)
    assertContiguous(nonstop, 400_000L * ms)
  }

  @Test fun keepSilenceStoresQuietAudioInThreeMinuteSpans() {
    val s = ChunkSegmenter(keepSilence = true)
    val spans = run(s, 400_000, { false }, { 7 })
    assertTrue(spans.all { it is ChunkSegmenter.Silent && it.pcm != null && it.pcmLength.toLong() == it.samples })
    assertEquals(180_000L * ms, spans[0].samples)
    assertContiguous(spans, 400_000L * ms)
  }

  @Test fun flushWithoutInputReturnsNothing() { assertNull(ChunkSegmenter().flush()) }

  @Test fun voiceActivityLearnsNoiseAndDetectsSpeech() {
    val vad = VoiceActivity()
    val buf = ShortArray(frame)
    var rnd = 1L
    fun noise(amplitude: Int) { for (i in 0 until frame) { rnd = (rnd * 1103515245 + 12345) and 0x7fffffff; buf[i] = ((rnd % (2 * amplitude + 1)) - amplitude).toShort() } }
    repeat(500) { noise(60); assertTrue("steady background noise is not speech", !vad.process(buf, frame) || it < 5) }
    var detected = 0
    repeat(50) { n -> for (i in 0 until frame) buf[i] = (6000 * sin(2 * PI * 220 * (n * frame + i) / 16000.0)).toInt().toShort(); if (vad.process(buf, frame)) detected++ }
    assertTrue("a loud voice-like tone is detected", detected >= 45)
    buf.fill(0)
    vad.process(buf, frame)
    assertTrue(vad.silenced)
  }
}
