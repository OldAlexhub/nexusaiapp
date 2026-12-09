package com.nexus_life_ai.wear

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.text.format.DateFormat
import android.text.format.DateUtils
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.AutoCenteringParams
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.PositionIndicator
import androidx.wear.compose.material.Scaffold
import androidx.wear.compose.material.Text
import androidx.wear.compose.material.TimeText
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.util.Date
import java.util.concurrent.TimeUnit
import com.nexus_life_ai.audio.QuietHours

private val Green = Color(0xFF34D399)
private val Amber = Color(0xFFFBBF24)
private val Red = Color(0xFFF87171)
private val Grey = Color(0xFF9CA3AF)
private val Panel = Color(0xFF1F2023)

/** What the watch screen shows, read from the recorder service and its preferences. */
private data class Snapshot(
  val armed: Boolean, val recording: Boolean, val reason: String?, val pausedHere: Boolean,
  val levelDb: Double, val noiseDb: Double, val speaking: Boolean,
  val mode: String, val phoneEnabled: Boolean?, val phonePausedUntil: Long, val phoneQuiet: Boolean?,
  val clipsToday: Int, val lastClipAt: Long, val pending: Int, val battery: Int,
)

private fun snapshot(context: Context): Snapshot {
  val p = WatchRecorderService.prefs(context)
  val s = WatchRecorderService.instance
  val phone = WatchRecorderService.phoneState(context)
  val hours = phone?.optJSONObject("quietHours")
  val battery = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
  return Snapshot(
    armed = WatchRecorderService.armed(context),
    recording = s?.recording == true,
    reason = WatchRecorderService.blocker(context),
    pausedHere = p.getLong("pausedUntil", 0) > System.currentTimeMillis(),
    levelDb = s?.levelDb ?: -90.0, noiseDb = s?.noiseDb ?: -55.0, speaking = s?.speaking == true,
    mode = phone?.optString("watchMode", "follow") ?: "follow",
    phoneEnabled = phone?.optBoolean("enabled"),
    phonePausedUntil = phone?.optLong("pausedUntil") ?: 0L,
    phoneQuiet = QuietHours.parse(hours?.optString("start"), hours?.optString("end"), hours?.optString("timezone"))?.active(),
    clipsToday = if (p.getString("clipsDay", "") == java.text.SimpleDateFormat("yyyyMMdd", java.util.Locale.US).format(Date())) p.getInt("clipsToday", 0) else 0,
    lastClipAt = p.getLong("lastClipAt", 0),
    pending = WatchRecorderService.clips(context).listFiles()?.count { it.name.endsWith(".m4a") } ?: 0,
    battery = battery?.let { it.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) * 100 / maxOf(1, it.getIntExtra(BatteryManager.EXTRA_SCALE, 100)) } ?: -1,
  )
}

/** One screen: start the watch microphone once, see at a glance what it is doing, pause it here. */
private const val ARM_EXTRA = "com.nexus_life_ai.ARM"

class WatchMainActivity : ComponentActivity() {
  private var tick by mutableIntStateOf(0)
  private val permissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
    if (WatchRecorderService.permitted(this)) start() else tick++
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // Only the first launch may arm from the install intent. Later launches must preserve Stop.
    val preferences = WatchRecorderService.prefs(this)
    if (savedInstanceState == null && !preferences.getBoolean("launchedBefore", false)) armFromPhone(intent)
    preferences.edit().putBoolean("launchedBefore", true).apply()
    setContent { MaterialTheme { WatchScreen(tick, ::toggle, ::togglePause) } }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
  }

  /**
   * The phone app installs this app over Wireless debugging, grants the microphone and opens it with this
   * extra on a first install only, so an update never turns a mic back on that was switched off here.
   */
  private fun armFromPhone(intent: Intent?) {
    if (intent?.getBooleanExtra(ARM_EXTRA, false) != true) return
    intent.removeExtra(ARM_EXTRA)
    if (WatchRecorderService.permitted(this) && !WatchRecorderService.armed(this)) start()
  }

  override fun onResume() {
    super.onResume()
    // A visible activity may start the microphone: resume listening after a reboot or a kill.
    if (WatchRecorderService.armed(this) && WatchRecorderService.permitted(this) && WatchRecorderService.instance == null)
      runCatching { WatchRecorderService.arm(this) }
    WatchRecorderService.sendPending(this)
    runCatching { WatchRecorderService.publishStatus(this) }
    tick++
  }

  private fun toggle() {
    if (WatchRecorderService.armed(this)) { WatchRecorderService.disarm(this); tick++; return }
    val missing = listOfNotNull(
      Manifest.permission.RECORD_AUDIO.takeIf { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED },
      Manifest.permission.POST_NOTIFICATIONS.takeIf { Build.VERSION.SDK_INT >= 33 && checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED },
    )
    if (missing.isNotEmpty()) permissions.launch(missing.toTypedArray()) else start()
  }

  private fun start() { runCatching { WatchRecorderService.arm(this) }; tick++ }

  private fun togglePause() {
    val paused = WatchRecorderService.prefs(this).getLong("pausedUntil", 0) > System.currentTimeMillis()
    WatchRecorderService.pauseHere(this, if (paused) 0 else 15)
    tick++
  }
}

@Composable
private fun WatchScreen(tick: Int, onToggle: () -> Unit, onPause: () -> Unit) {
  val context = LocalContext.current
  var state by remember { mutableStateOf(snapshot(context)) }
  var phoneConnected by remember { mutableStateOf<Boolean?>(null) }
  LaunchedEffect(tick) { while (true) { state = snapshot(context); delay(500) } }
  LaunchedEffect(Unit) {
    while (true) {
      phoneConnected = withContext(Dispatchers.IO) {
        runCatching { Tasks.await(Wearable.getNodeClient(context).connectedNodes, 5, TimeUnit.SECONDS).isNotEmpty() }.getOrNull()
      }
      delay(10_000)
    }
  }
  val list = rememberScalingLazyListState(initialCenterItemIndex = 1)
  val (title, color) = when {
    !state.armed -> "Off" to Grey
    state.recording -> (if (state.speaking) "Hearing you" else "Listening") to Green
    state.pausedHere -> "Paused" to Amber
    state.reason == null -> "Starting…" to Amber
    else -> "Waiting" to Amber
  }
  Scaffold(
    modifier = Modifier.background(Color.Black),
    timeText = { TimeText() },
    positionIndicator = { PositionIndicator(scalingLazyListState = list) },
  ) {
    ScalingLazyColumn(
      state = list,
      modifier = Modifier.fillMaxSize(),
      autoCentering = AutoCenteringParams(itemIndex = 1),
      verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
      item { Text("Nexus", color = Grey, fontSize = 14.sp) }
      item {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
          Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(14.dp).background(color, CircleShape))
            Spacer(Modifier.width(8.dp))
            Text(title, color = color, fontSize = 26.sp, fontWeight = FontWeight.Bold)
          }
          val why = state.reason?.takeIf { state.armed && !state.recording && it != "Off" }
          if (why != null) Text(why, color = Color.White, fontSize = 16.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp))
        }
      }
      if (state.recording) item { LevelMeter(state) }
      item {
        Chip(
          onClick = onToggle,
          label = { Text(if (state.armed) "Stop watch mic" else "Start watch mic", fontSize = 17.sp, fontWeight = FontWeight.Bold) },
          colors = if (state.armed) ChipDefaults.chipColors(backgroundColor = Color(0xFF7F1D1D), contentColor = Color.White)
          else ChipDefaults.chipColors(backgroundColor = Green, contentColor = Color.Black),
          modifier = Modifier.fillMaxWidth(),
        )
      }
      if (state.armed) item {
        Chip(
          onClick = onPause,
          label = { Text(if (state.pausedHere) "Resume" else "Pause 15 min", fontSize = 17.sp) },
          colors = ChipDefaults.chipColors(backgroundColor = Color(0xFF374151), contentColor = Color.White),
          modifier = Modifier.fillMaxWidth(),
        )
      }
      item {
        Column(
          Modifier.fillMaxWidth().background(Panel, RoundedCornerShape(18.dp)).padding(horizontal = 14.dp, vertical = 10.dp),
          verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
          Info("Phone", when (phoneConnected) { true -> "Connected"; false -> "Not connected"; null -> "Checking…" },
            when (phoneConnected) { true -> Green; false -> Red; null -> Grey })
          val now = System.currentTimeMillis()
          Info("Phone recorder", when {
            state.phoneEnabled == null -> "Not heard from yet"
            state.phoneEnabled == false -> "Off"
            state.phoneQuiet == null -> "Waiting for settings"
            state.phoneQuiet == true -> "Quiet hours"
            state.phonePausedUntil > now -> "Paused until " + DateFormat.getTimeFormat(context).format(Date(state.phonePausedUntil))
            else -> "Recording"
          }, if (state.phoneEnabled == true && state.phoneQuiet == false && state.phonePausedUntil <= now) Green else Amber)
          Info("Mode", when (state.mode) { "always" -> "Always on"; "off" -> "Off"; else -> "Follows phone" })
          Info("Clips today", state.clipsToday.toString())
          if (state.lastClipAt > 0) Info("Last clip", DateUtils.getRelativeTimeSpanString(state.lastClipAt, now, DateUtils.MINUTE_IN_MILLIS).toString())
          Info("To send", if (state.pending > 0) "${state.pending} clips" else "All sent", if (state.pending > 20) Amber else Color.White)
          if (state.battery >= 0) Info("Battery", "${state.battery}%", if (state.battery < 20) Amber else Color.White)
        }
      }
      item {
        Text(
          "Sends to your phone over Bluetooth. Wi-Fi can stay off.",
          color = Grey, fontSize = 13.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(horizontal = 8.dp),
        )
      }
    }
  }
}

@Composable
private fun LevelMeter(state: Snapshot) {
  // Loudness above the learned room noise, 0..30 dB mapped to the bar.
  val fraction = ((state.levelDb - state.noiseDb) / 30.0).coerceIn(0.03, 1.0).toFloat()
  Box(Modifier.fillMaxWidth(0.8f).height(10.dp).background(Panel, RoundedCornerShape(5.dp))) {
    Box(Modifier.fillMaxWidth(fraction).height(10.dp).background(if (state.speaking) Green else Grey, RoundedCornerShape(5.dp)))
  }
}

@Composable
private fun Info(label: String, value: String, color: Color = Color.White) {
  Column {
    Text(label, color = Grey, fontSize = 13.sp)
    Text(value, color = color, fontSize = 17.sp, fontWeight = FontWeight.Medium)
  }
}
