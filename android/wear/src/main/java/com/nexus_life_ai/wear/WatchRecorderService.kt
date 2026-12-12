package com.nexus_life_ai.wear

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTimestamp
import android.media.MediaRecorder
import android.os.BatteryManager
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Process
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.core.content.pm.PackageInfoCompat
import com.google.android.gms.wearable.Asset
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import com.nexus_life_ai.audio.AacWriter
import com.nexus_life_ai.audio.ChunkSegmenter
import com.nexus_life_ai.audio.VoiceActivity
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.Instant
import com.nexus_life_ai.audio.QuietHours
import java.util.UUID
import java.util.concurrent.Executors

/**
 * Galaxy Watch microphone as a second source for the phone recorder. Armed once by a tap (Android
 * only lets a visible app start the microphone); afterwards it follows the phone recorder: it records
 * while the phone recorder is switched on and not paused, even when the phone is out of reach, and
 * stops whenever the phone is paused or off. Only speech is kept: short clips go to the phone over
 * the Data Layer, which uploads them with its own chunks.
 */
class WatchRecorderService : Service() {
  companion object {
    private const val CHANNEL = "nexus-watch-recorder"
    private const val ALERTS = "nexus-watch-alerts"
    private const val NOTIFICATION = 31001
    private const val RESUME = 31002
    const val PHONE_STATE = "/nexus/phone/recorder"
    const val CLIP = "/nexus/audio/clip/"
    const val STATUS = "/nexus/watch/status"
    private const val FRAME = 320

    @Volatile var instance: WatchRecorderService? = null
      private set
    @Volatile private var playbackActive=false
    fun setPlayback(context:Context,active:Boolean){playbackActive=active;instance?.wake()}

    fun prefs(context: Context): SharedPreferences = context.getSharedPreferences("nexus-watch", Context.MODE_PRIVATE)
    fun permitted(context: Context) = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
    fun armed(context: Context) = prefs(context).getBoolean("armed", false)
    fun phoneState(context: Context): JSONObject? = prefs(context).getString("phoneState", null)?.let { runCatching { JSONObject(it) }.getOrNull() }
    private fun quietHours(context: Context): QuietHours? {
      val hours = phoneState(context)?.optJSONObject("quietHours")
      return QuietHours.parse(hours?.optString("start"), hours?.optString("end"), hours?.optString("timezone"))
    }
    fun clips(context: Context) = File(context.filesDir, "clips").apply { mkdirs() }

    fun arm(context: Context) {
      prefs(context).edit().putBoolean("armed", true).apply()
      ContextCompat.startForegroundService(context, Intent(context, WatchRecorderService::class.java))
    }
    fun disarm(context: Context) {
      prefs(context).edit().putBoolean("armed", false).apply()
      instance?.shutdown() ?: publishStatus(context)
    }
    fun pauseHere(context: Context, minutes: Int) {
      prefs(context).edit().putLong("pausedUntil", if (minutes > 0) System.currentTimeMillis() + minutes * 60_000L else 0L).apply()
      instance?.wake()
    }

    /** Why the watch is (not) recording right now. Null means it should record. */
    fun blocker(context: Context): String? {
      val p = prefs(context)
      if (!p.getBoolean("armed", false)) return "Off"
      if (!permitted(context)) return "Microphone permission needed"
      if (playbackActive) return "Paused for spoken answer"
      val state = phoneState(context)
      val mode = state?.optString("watchMode", "follow") ?: "follow"
      if (mode == "off") return "Turned off in the phone app"
      val hours = quietHours(context) ?: return "Waiting for quiet hours from phone"
      if (hours.active()) return "Quiet hours"
      if (p.getLong("pausedUntil", 0) > System.currentTimeMillis()) return "Paused on the watch"
      if (mode == "follow" || mode == "smart") {
        if (state == null) return "Waiting for the phone app"
        if (!state.optBoolean("enabled")) return "Phone recorder is off"
        if (state.optLong("pausedUntil") > System.currentTimeMillis()) return "Phone recorder is paused"
      }
      val fresh=state!=null&&System.currentTimeMillis()-state.optLong("at") in 0..120_000L
      if(fresh&&state?.optBoolean("playbackActive")==true)return "Phone is playing audio"
      if(mode=="smart"&&state!=null&&com.nexus_life_ai.audio.PhoneCoverage.clear(System.currentTimeMillis(),state.optLong("at"),state.optBoolean("recording"),state.optBoolean("silenced"),state.optDouble("noise",0.0),state.optDouble("level",-90.0),state.optBoolean("speaking")))return "Phone microphone has clear coverage"
      val battery = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      val level = battery?.let { it.getIntExtra(BatteryManager.EXTRA_LEVEL, 100) * 100 / maxOf(1, it.getIntExtra(BatteryManager.EXTRA_SCALE, 100)) } ?: 100
      val charging = (battery?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0
      if (level < 15 && !charging) return "Watch battery below 15%"
      if (pendingBytes(context) > 300L * 1024 * 1024) return "Watch storage full until the phone collects clips"
      return null
    }

    fun pendingBytes(context: Context) = clips(context).listFiles()?.filter { it.name.endsWith(".m4a") }?.sumOf { it.length() } ?: 0L

    fun notifyResume(context: Context) {
      channels(context)
      val open = PendingIntent.getActivity(context, 7, Intent(context, WatchMainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      val n = NotificationCompat.Builder(context, ALERTS).setSmallIcon(android.R.drawable.ic_btn_speak_now)
        .setContentTitle("Nexus watch mic is waiting").setContentText("Tap once to let the watch listen again.")
        .setContentIntent(open).setAutoCancel(true).build()
      runCatching { context.getSystemService(NotificationManager::class.java).notify(RESUME, n) }
    }

    fun channels(context: Context) {
      val m = context.getSystemService(NotificationManager::class.java)
      m.createNotificationChannel(NotificationChannel(CHANNEL, "Watch microphone", NotificationManager.IMPORTANCE_LOW))
      m.createNotificationChannel(NotificationChannel(ALERTS, "Watch microphone alerts", NotificationManager.IMPORTANCE_DEFAULT))
    }

    /** Health report for the phone app (and through it, the server status page). */
    fun publishStatus(context: Context) {
      val p = prefs(context)
      val s = instance
      val pending = clips(context).listFiles()?.count { it.name.endsWith(".m4a") } ?: 0
      val battery = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      // The phone compares this with the watch app it carries and offers an update.
      val app = runCatching { context.packageManager.getPackageInfo(context.packageName, 0) }.getOrNull()
      val status = JSONObject()
        .put("armed", p.getBoolean("armed", false)).put("running", s != null).put("recording", s?.recording == true)
        .put("receivedPhoneCommandId",phoneState(context)?.optString("commandId")?:JSONObject.NULL)
        .put("reason", blocker(context) ?: JSONObject.NULL).put("pendingClips", pending).put("pendingBytes", pendingBytes(context))
        .put("lastClipAt", p.getLong("lastClipAt", 0)).put("clipsToday", p.getInt("clipsToday", 0))
        .put("battery", battery?.let { it.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) * 100 / maxOf(1, it.getIntExtra(BatteryManager.EXTRA_SCALE, 100)) } ?: -1)
        .put("charging", (battery?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0)
        .put("sessionId", s?.sessionId ?: JSONObject.NULL)
        .put("endedSessions", JSONArray(p.getString("endedSessions", "[]")))
        .put("appVersionCode", app?.let { PackageInfoCompat.getLongVersionCode(it) } ?: JSONObject.NULL)
        .put("appVersionName", app?.versionName ?: JSONObject.NULL)
        .put("at", System.currentTimeMillis())
      val request = PutDataMapRequest.create(STATUS).apply { dataMap.putString("status", status.toString()) }.asPutDataRequest()
      Wearable.getDataClient(context).putDataItem(request)
    }

    /** Offers every stored clip that has not been handed to the Data Layer yet. */
    fun sendPending(context: Context) {
      for (sidecar in clips(context).listFiles()?.filter { it.name.endsWith(".json") }.orEmpty()) {
        val meta = runCatching { JSONObject(sidecar.readText()) }.getOrNull() ?: continue
        if (meta.optBoolean("offered")) continue
        val audio = File(sidecar.path.removeSuffix(".json") + ".m4a")
        if (!audio.exists()) { sidecar.delete(); continue }
        val request = PutDataMapRequest.create(CLIP + meta.getString("id")).apply {
          dataMap.putString("meta", meta.toString())
          dataMap.putAsset("audio", Asset.createFromBytes(audio.readBytes()))
        }.asPutDataRequest().setUrgent()
        Wearable.getDataClient(context).putDataItem(request).addOnSuccessListener {
          sidecar.writeText(meta.put("offered", true).toString())
        }
      }
    }
  }

  private val main = Handler(Looper.getMainLooper())
  private val lock = Object()
  private val encoder = Executors.newSingleThreadExecutor()
  @Volatile private var stopping = false
  @Volatile var recording = false
    private set
  /** Live microphone level for the watch screen (dBFS), its learned noise floor, and whether speech is heard. */
  @Volatile var levelDb = -90.0
    private set
  @Volatile var noiseDb = -55.0
    private set
  @Volatile var speaking = false
    private set
  var sessionId = ""
    private set
  private var sessionStarted = 0L
  private var thread: Thread? = null
  @Volatile private var anchorPos = 0L
  @Volatile private var anchorWall = 0L
  private val heartbeat = object : Runnable { override fun run() { publishStatus(this@WatchRecorderService); sendPending(this@WatchRecorderService); main.postDelayed(this, 5 * 60_000) } }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (!armed(this) || !permitted(this)) { if (instance == null) stopSelf(); return START_NOT_STICKY }
    channels(this)
    try {
      ServiceCompat.startForeground(this, NOTIFICATION, notification("Following your phone recorder"), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
    } catch (_: Exception) {
      notifyResume(this); stopSelf(); return START_NOT_STICKY
    }
    getSystemService(NotificationManager::class.java).cancel(RESUME)
    if (instance == null) {
      instance = this
      stopping = false
      sessionId = UUID.randomUUID().toString()
      sessionStarted = System.currentTimeMillis()
      prefs(this).edit().putInt("sequence", 0).apply()
      thread = Thread({ record() }, "NexusWatchRecorder").apply { start() }
      main.post(heartbeat)
    }
    return START_STICKY
  }

  @Volatile private var recheck = false
  @Volatile private var schedule: QuietHours? = null
  fun wake() { schedule = quietHours(this); recheck = true; synchronized(lock) { lock.notifyAll() }; main.post { publishStatus(this) } }

  fun shutdown() {
    if (stopping) return
    stopping = true
    wake()
    Thread({
      runCatching { thread?.join(5_000) }
      encoder.shutdown()
      runCatching { encoder.awaitTermination(60, java.util.concurrent.TimeUnit.SECONDS) }
      endSession()
      main.post {
        instance = null
        main.removeCallbacks(heartbeat)
        publishStatus(this)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
      }
    }, "NexusWatchStop").start()
  }

  private fun endSession() {
    if (sessionId.isEmpty()) return
    val p = prefs(this)
    val ended = JSONArray(p.getString("endedSessions", "[]"))
    ended.put(JSONObject().put("id", sessionId).put("endedAt", Instant.ofEpochMilli(System.currentTimeMillis()).toString()))
    val recent = JSONArray(); for (i in maxOf(0, ended.length() - 10) until ended.length()) recent.put(ended.get(i))
    p.edit().putString("endedSessions", recent.toString()).apply()
  }

  override fun onDestroy() {
    if (!stopping) {
      stopping = true
      wake()
      runCatching { thread?.join(2_000) }
      encoder.shutdown()
      endSession()
      instance = null
      if (armed(this)) notifyResume(this)
    }
    main.removeCallbacks(heartbeat)
    super.onDestroy()
  }

  private fun notification(text: String): Notification {
    val open = PendingIntent.getActivity(this, 8, Intent(this, WatchMainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    return NotificationCompat.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle("Nexus watch mic").setContentText(text).setContentIntent(open)
      .setOngoing(true).setSilent(true).setOnlyAlertOnce(true).setCategory(NotificationCompat.CATEGORY_SERVICE).build()
  }

  private fun updateNotification(text: String) {
    runCatching { getSystemService(NotificationManager::class.java).notify(NOTIFICATION, notification(text)) }
  }

  @Suppress("MissingPermission")
  private fun openRecorder(): AudioRecord? {
    val min = AudioRecord.getMinBufferSize(AacWriter.SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    for (source in listOf(MediaRecorder.AudioSource.VOICE_RECOGNITION, MediaRecorder.AudioSource.MIC)) {
      val r = runCatching { AudioRecord(source, AacWriter.SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min * 4, 32000)) }.getOrNull() ?: continue
      if (r.state == AudioRecord.STATE_INITIALIZED) return r
      r.release()
    }
    return null
  }

  private fun record() {
    Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
    // Shorter clips than the phone: they travel over Bluetooth and arrive inside the server's grace window.
    val segmenter = ChunkSegmenter(minChunkMs = 30_000, maxChunkMs = 120_000, closeAfterSilenceMs = 8_000)
    val vad = VoiceActivity()
    val frame = ShortArray(FRAME)
    var position = 0L
    while (!stopping) {
      schedule = quietHours(this)
      val reason = blocker(this)
      if (reason != null) {
        recording = false
        updateNotification(reason)
        main.post { publishStatus(this) }
        synchronized(lock) { if (!stopping) lock.wait(60_000L - System.currentTimeMillis() % 60_000) }
        continue
      }
      val record = openRecorder()
      if (record == null) { updateNotification("Microphone unavailable, retrying"); synchronized(lock) { lock.wait(15_000) }; continue }
      val base = position
      try {
        record.startRecording()
        recording = true
        updateNotification("Listening with your phone")
        main.post { publishStatus(this) }
        var frames = 0
        while (!stopping) {
          if (schedule?.active() != false || playbackActive) break
          // A phone pause arrives as a wake-up; battery and storage are re-checked every 30 s.
          if (recheck || (frames % 1500 == 0 && frames > 0)) { recheck = false; if (blocker(this) != null) break }
          val n = record.read(frame, 0, FRAME)
          if (schedule?.active() != false) break
          if (n <= 0) { if (n == AudioRecord.ERROR_DEAD_OBJECT) break else continue }
          if (frames++ % 500 == 0) {
            val ts = AudioTimestamp()
            if (record.getTimestamp(ts, AudioTimestamp.TIMEBASE_MONOTONIC) == AudioRecord.SUCCESS) {
              anchorWall = System.currentTimeMillis() - (System.nanoTime() - ts.nanoTime) / 1_000_000; anchorPos = base + ts.framePosition
            } else { anchorWall = System.currentTimeMillis(); anchorPos = position }
          }
          val speech = vad.process(frame, n)
          levelDb = vad.levelDb; noiseDb = vad.noiseDb; speaking = speech
          val spans = segmenter.push(frame, n, speech, vad.silenced)
          position = segmenter.position
          for (span in spans) if (span is ChunkSegmenter.Speech) save(span)
        }
      } catch (_: Exception) {
        synchronized(lock) { lock.wait(5_000) }
      } finally {
        runCatching { record.stop() }
        record.release()
        recording = false
        segmenter.flush()?.let { if (it is ChunkSegmenter.Speech) save(it) }
        position = segmenter.position
      }
    }
  }

  private fun save(span: ChunkSegmenter.Speech) {
    val durationMs = (span.samples / ChunkSegmenter.RATE).toInt()
    if (durationMs < 1500 || span.speechRatio < 0.05) return
    val startWall = anchorWall + (span.startSample - anchorPos) / ChunkSegmenter.RATE
    val p = prefs(this)
    val seq = p.getInt("sequence", 0)
    p.edit().putInt("sequence", seq + 1).apply()
    val id = UUID.randomUUID().toString()
    val classification = phoneState(this)?.optString("classification", "personal") ?: "personal"
    val pcm = span.pcm
    val length = span.pcmLength
    val ratio = span.speechRatio
    val silencedMs = (span.silencedSamples / ChunkSegmenter.RATE).toInt()
    val session = JSONObject().put("startedAt", Instant.ofEpochMilli(sessionStarted).toString()).put("classification", classification)
      .put("device", "watch").put("watch", true)
    try { encoder.execute {
      try {
        val audio = File(clips(this), "$id.m4a")
        AacWriter.encode(pcm, length, audio, 32000)
        val meta = JSONObject().put("id", id).put("sessionId", sessionId).put("sequence", seq)
          .put("startedAt", Instant.ofEpochMilli(startWall).toString()).put("durationMs", durationMs)
          .put("speechRatio", ratio.coerceIn(0.0, 1.0)).put("silencedMs", silencedMs).put("sha256", AacWriter.sha256(audio)).put("session", session)
        File(clips(this), "$id.json").writeText(meta.toString())
        val today = java.text.SimpleDateFormat("yyyyMMdd", java.util.Locale.US).format(java.util.Date())
        val count = if (p.getString("clipsDay", "") == today) p.getInt("clipsToday", 0) + 1 else 1
        p.edit().putLong("lastClipAt", System.currentTimeMillis()).putString("clipsDay", today).putInt("clipsToday", count).apply()
        sendPending(this)
      } catch (_: Exception) { }
    } } catch (_: java.util.concurrent.RejectedExecutionException) { }
  }
}
