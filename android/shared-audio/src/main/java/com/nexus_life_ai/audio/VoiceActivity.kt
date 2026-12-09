package com.nexus_life_ai.audio

import kotlin.math.log10
import kotlin.math.max
import kotlin.math.sqrt

/**
 * Adaptive energy voice-activity detector for 16 kHz PCM16 frames (20 ms).
 * Shared by the phone recorder and the Galaxy Watch recorder.
 *
 * The noise floor follows quiet passages quickly and loud ones slowly (about 10 s), so steady
 * background noise (car, fan) is learned while speech is not. Two consecutive loud frames start
 * speech (ignores clicks); a hangover keeps short pauses between words inside the same span.
 */
class VoiceActivity(private val marginDb: Double = 11.0, private val hangFrames: Int = 15) {
  var noiseDb = -55.0
    private set
  var levelDb = -90.0
    private set
  /** True when the frame is exact digital silence: Android silenced our capture (call, other app). */
  var silenced = false
    private set
  private var hang = 0
  private var onset = 0

  fun process(frame: ShortArray, count: Int): Boolean {
    var sum = 0.0
    var zeros = 0
    for (i in 0 until count) {
      val v = frame[i].toDouble()
      sum += v * v
      if (frame[i].toInt() == 0) zeros++
    }
    silenced = count > 0 && zeros == count
    val rms = sqrt(sum / max(1, count)) / 32768.0
    levelDb = 20 * log10(max(rms, 1e-6))
    if (!silenced) {
      noiseDb = if (levelDb < noiseDb) noiseDb * 0.9 + levelDb * 0.1 else noiseDb * 0.998 + levelDb * 0.002
      noiseDb = noiseDb.coerceIn(-90.0, -25.0)
    }
    val loud = !silenced && levelDb > max(noiseDb + marginDb, -52.0)
    onset = if (loud) onset + 1 else 0
    if (onset >= 2) hang = hangFrames else if (hang > 0) hang--
    return hang > 0
  }
}
