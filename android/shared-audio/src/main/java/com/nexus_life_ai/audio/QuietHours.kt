package com.nexus_life_ai.audio

import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId

/** Server preferences, evaluated on each device so losing the phone connection cannot skip a pause. */
class QuietHours private constructor(val start: String, val end: String, val timezone: String) {
  private val from = LocalTime.parse(start)
  private val until = LocalTime.parse(end)
  private val zone = ZoneId.of(timezone)

  fun active(now: Long = System.currentTimeMillis()): Boolean {
    if (from == until) return false // Same convention as the server: equal times disable quiet hours.
    val time = Instant.ofEpochMilli(now).atZone(zone).toLocalTime()
    return if (from < until) time >= from && time < until else time >= from || time < until
  }

  companion object {
    fun parse(start: String?, end: String?, timezone: String?): QuietHours? = runCatching {
      require(start != null && start.matches(Regex("(?:[01][0-9]|2[0-3]):[0-5][0-9]")))
      require(end != null && end.matches(Regex("(?:[01][0-9]|2[0-3]):[0-5][0-9]")))
      require(!timezone.isNullOrBlank())
      QuietHours(start, end, timezone)
    }.getOrNull()
  }
}
