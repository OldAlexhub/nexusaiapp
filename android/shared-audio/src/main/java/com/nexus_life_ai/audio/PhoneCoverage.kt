package com.nexus_life_ai.audio

/** Conservative power-saving hint. Missing, stale or weak phone audio keeps the watch eligible. */
object PhoneCoverage {
 fun clear(now:Long,at:Long,recording:Boolean,silenced:Boolean,noise:Double,level:Double,speaking:Boolean):Boolean =
  now-at in 0..120_000L && recording && !silenced && noise.isFinite() && noise < -35.0 &&
   (!speaking || (level.isFinite() && level-noise >= 12.0))
}
