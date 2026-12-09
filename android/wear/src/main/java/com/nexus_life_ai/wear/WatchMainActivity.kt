package com.nexus_life_ai.wear

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.format.DateUtils
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** One screen: arm the watch microphone once, see what it is doing, pause it here. */
class WatchMainActivity : Activity() {
  private val handler = Handler(Looper.getMainLooper())
  private lateinit var state: TextView
  private lateinit var detail: TextView
  private lateinit var arm: Button
  private lateinit var pause: Button
  private val refresh = object : Runnable { override fun run() { render(); handler.postDelayed(this, 2_000) } }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val pad = (resources.displayMetrics.widthPixels * 0.12).toInt()
    val column = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(pad, pad / 2, pad, pad)
    }
    column.addView(TextView(this).apply { text = "Nexus"; textSize = 18f; setTextColor(Color.WHITE); gravity = Gravity.CENTER })
    state = TextView(this).apply { textSize = 14f; setTextColor(Color.rgb(140, 220, 200)); gravity = Gravity.CENTER; setPadding(0, 8, 0, 4) }
    detail = TextView(this).apply { textSize = 12f; setTextColor(Color.LTGRAY); gravity = Gravity.CENTER }
    arm = Button(this).apply { setOnClickListener { toggle() } }
    pause = Button(this).apply { setOnClickListener { togglePause() } }
    column.addView(state); column.addView(arm); column.addView(pause); column.addView(detail)
    setContentView(ScrollView(this).apply { setBackgroundColor(Color.BLACK); addView(column) })
  }

  override fun onResume() {
    super.onResume()
    // A visible activity may start the microphone: resume listening after a reboot or a kill.
    if (WatchRecorderService.armed(this) && WatchRecorderService.permitted(this) && WatchRecorderService.instance == null)
      runCatching { WatchRecorderService.arm(this) }
    WatchRecorderService.sendPending(this)
    handler.post(refresh)
  }

  override fun onPause() { handler.removeCallbacks(refresh); super.onPause() }

  private fun toggle() {
    if (WatchRecorderService.armed(this)) { WatchRecorderService.disarm(this); render(); return }
    val missing = listOfNotNull(Manifest.permission.RECORD_AUDIO.takeIf { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED },
      Manifest.permission.POST_NOTIFICATIONS.takeIf { Build.VERSION.SDK_INT >= 33 && checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED })
    if (missing.isNotEmpty()) requestPermissions(missing.toTypedArray(), 5) else start()
  }

  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (WatchRecorderService.permitted(this)) start() else render()
  }

  private fun start() { runCatching { WatchRecorderService.arm(this) }; render() }

  private fun togglePause() {
    val paused = WatchRecorderService.prefs(this).getLong("pausedUntil", 0) > System.currentTimeMillis()
    WatchRecorderService.pauseHere(this, if (paused) 0 else 15)
    render()
  }

  private fun render() {
    val armed = WatchRecorderService.armed(this)
    val running = WatchRecorderService.instance
    val reason = WatchRecorderService.blocker(this)
    val p = WatchRecorderService.prefs(this)
    state.text = when {
      !armed -> "Watch mic is off"
      running?.recording == true -> "Listening"
      running == null -> "Tap Start to resume"
      else -> reason ?: "Starting…"
    }
    arm.text = if (armed) "Stop watch mic" else "Start watch mic"
    val paused = p.getLong("pausedUntil", 0) > System.currentTimeMillis()
    pause.text = if (paused) "Resume" else "Pause 15 min"
    pause.isEnabled = armed
    val last = p.getLong("lastClipAt", 0)
    val pending = WatchRecorderService.clips(this).listFiles()?.count { it.name.endsWith(".m4a") } ?: 0
    val mode = WatchRecorderService.phoneState(this)?.optString("watchMode", "follow") ?: "follow"
    detail.text = listOfNotNull(
      "Mode: " + (if (mode == "always") "always on" else if (mode == "off") "off" else "follows phone"),
      "Clips today: ${p.getInt("clipsToday", 0)}",
      if (last > 0) "Last clip " + DateUtils.getRelativeTimeSpanString(last) else null,
      if (pending > 0) "$pending waiting for the phone" else "Phone has every clip",
    ).joinToString("\n")
  }
}
