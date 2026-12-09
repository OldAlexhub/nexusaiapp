package com.nexus_life_ai

import com.nexus_life_ai.audio.QuietHours
import org.junit.Assert.*
import org.junit.Test
import java.time.Instant

class QuietHoursTest {
  private fun at(iso: String) = Instant.parse(iso).toEpochMilli()
  private val night = QuietHours.parse("22:00", "07:00", "America/New_York")!!

  @Test fun overnightIncludesStartAndExcludesEnd() {
    assertFalse(night.active(at("2026-12-09T02:59:59.999Z")))
    assertTrue(night.active(at("2026-12-09T03:00:00Z")))
    assertTrue(night.active(at("2026-12-09T05:00:00Z")))
    assertTrue(night.active(at("2026-12-09T11:59:59.999Z")))
    assertFalse(night.active(at("2026-12-09T12:00:00Z")))
  }

  @Test fun daytimeWindowAndMidnightWork() {
    val hours = QuietHours.parse("12:00", "14:00", "UTC")!!
    assertFalse(hours.active(at("2026-12-08T11:59:00Z")))
    assertTrue(hours.active(at("2026-12-08T12:00:00Z")))
    assertFalse(hours.active(at("2026-12-08T14:00:00Z")))
    val midnight = QuietHours.parse("00:00", "07:00", "UTC")!!
    assertTrue(midnight.active(at("2026-12-08T00:00:00Z")))
    assertFalse(midnight.active(at("2026-12-08T23:59:59Z")))
  }

  @Test fun equalTimesDisableQuietHours() {
    val disabled = QuietHours.parse("22:00", "22:00", "America/New_York")!!
    for (hour in 0..23) assertFalse(disabled.active(at("2026-12-08T00:00:00Z") + hour * 3_600_000L))
  }

  @Test fun usesConfiguredTimezoneInsteadOfDeviceTimezone() {
    val old = java.util.TimeZone.getDefault()
    try {
      java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("Asia/Tokyo"))
      assertTrue(night.active(at("2026-12-09T03:00:00Z")))
      assertFalse(night.active(at("2026-12-09T12:00:00Z")))
    } finally { java.util.TimeZone.setDefault(old) }
  }

  @Test fun springForwardUsesWallTimeAfterDstChange() {
    assertTrue(night.active(at("2026-03-08T06:59:59Z")))
    assertTrue(night.active(at("2026-03-08T07:00:00Z")))
    assertTrue(night.active(at("2026-03-08T10:59:59Z")))
    assertFalse(night.active(at("2026-03-08T11:00:00Z")))
  }

  @Test fun fallBackKeepsBothRepeatedHoursQuiet() {
    assertTrue(night.active(at("2026-11-01T05:30:00Z")))
    assertTrue(night.active(at("2026-11-01T06:30:00Z")))
    assertTrue(night.active(at("2026-11-01T11:59:59Z")))
    assertFalse(night.active(at("2026-11-01T12:00:00Z")))
  }

  @Test fun invalidOrMissingSettingsCannotEnableCapture() {
    assertNull(QuietHours.parse(null, null, null))
    assertNull(QuietHours.parse("24:00", "07:00", "UTC"))
    assertNull(QuietHours.parse("22:00", "07:99", "UTC"))
    assertNull(QuietHours.parse("22:00", "07:00", "Not/AZone"))
    assertNull(QuietHours.parse("22:00", "07:00", ""))
  }
}
