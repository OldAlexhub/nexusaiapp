package com.nexus_life_ai

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTimestamp
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Process
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.nexus_life_ai.audio.AacWriter
import com.nexus_life_ai.audio.ChunkSegmenter
import com.nexus_life_ai.audio.VoiceActivity
import com.nexus_life_ai.audio.QuietHours
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.time.Instant
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Continuous phone-microphone recorder (Plaud/Limitless style). Runs as a microphone foreground
 * service with a permanent notification; speech is cut into chunks, encoded to AAC and queued for the
 * server, which archives and transcribes them. Quiet time is kept as metadata only unless the owner
 * asks to keep it. Pause always wins and resumes on its own.
 */
class NexusRecorderService : Service() {
  companion object {
    private const val CHANNEL = "nexus-recorder"
    private const val ALERTS = "nexus-recorder-alerts"
    const val NOTIFICATION = 27343
    const val RESUME_NOTIFICATION = 27344
    const val ACTION_STOP = "com.nexus_life_ai.recorder.STOP"
    const val ACTION_PAUSE = "com.nexus_life_ai.recorder.PAUSE"
    const val ACTION_RESUME = "com.nexus_life_ai.recorder.RESUME"
    private const val FRAME = 320

    @Volatile var instance: NexusRecorderService? = null
      private set
    /** Live events (level, partial and final draft text, state) for the open app screen. */
    @Volatile var listener: ((String) -> Unit)? = null
    @Volatile var playbackActive=false
      private set
    fun setPlayback(context:Context,active:Boolean){playbackActive=active;instance?.reconfigure(config(context));runCatching{WatchBridge.publish(context)}}

    private val KEYS = mapOf(
      "enabled" to false, "classification" to "personal", "keepSilence" to false, "liveDraft" to true,
      "liveLanguages" to "auto", "wifiOnly" to false, "localKeepDays" to 2, "micSource" to "voice_recognition",
      "watchMode" to "follow", "pausedUntil" to 0L, "bitRate" to 48000,
    )

    @Synchronized fun config(context: Context): JSONObject {
      val saved = runCatching { JSONObject(NexusStore(context).cacheGet("recorder") ?: "{}") }.getOrDefault(JSONObject())
      return JSONObject().apply { for ((k, v) in KEYS) put(k, if (saved.has(k)) saved.get(k) else v) }
    }

    @Synchronized fun configure(context: Context, patch: JSONObject): JSONObject {
      val next = config(context)
      for (key in patch.keys()) {
        require(key in KEYS) { "Unknown recorder setting $key" }
        val value = patch.get(key)
        when (key) {
          "classification" -> require(value in listOf("personal", "family", "professional"))
          "micSource" -> require(value in listOf("voice_recognition", "mic", "unprocessed", "camcorder"))
          "watchMode" -> require(value in listOf("smart", "follow", "always", "off"))
          "localKeepDays" -> require((value as Number).toInt() in 0..30)
          "bitRate" -> require((value as Number).toInt() in listOf(24000, 32000, 48000, 64000))
          "liveLanguages" -> require(value is String && value.length <= 80)
        }
        next.put(key, value)
      }
      NexusStore(context).cacheSet("recorder", next.toString())
      instance?.reconfigure(next)
      runCatching { WatchBridge.publish(context) }
      NexusWidget.refresh(context)
      return next
    }

    fun permitted(context: Context) = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
    private fun signedIn(context: Context) = NexusStore(context).secureGet("nexus_session") != null

    /** Starts from a visible app screen or a notification tap (Android requires one for the microphone). */
    fun start(context: Context) {
      check(permitted(context)) { "Allow microphone access to record" }
      check(signedIn(context)) { "Connect to Nexus first" }
      configure(context, JSONObject().put("enabled", true).put("pausedUntil", 0L))
      ContextCompat.startForegroundService(context, Intent(context, NexusRecorderService::class.java))
    }

    fun stop(context: Context) {
      configure(context, JSONObject().put("enabled", false).put("pausedUntil", 0L))
      instance?.shutdown()
    }

    fun pause(context: Context, minutes: Int) {
      require(minutes in 1..24 * 60)
      configure(context, JSONObject().put("pausedUntil", System.currentTimeMillis() + minutes * 60_000L))
    }

    fun resume(context: Context) {
      configure(context, JSONObject().put("pausedUntil", 0L))
      if (instance == null && config(context).optBoolean("enabled")) runCatching { start(context) }
    }

    /**
     * Keeps the recorder running whenever it should. From a visible activity it simply starts; from
     * the background (boot, update, a killed process) Android forbids starting the microphone, so a
     * single "tap to resume" notification is posted instead.
     */
    fun ensure(context: Context, interactive: Boolean) {
      val c = config(context)
      if (!c.optBoolean("enabled") || instance != null || !permitted(context) || !signedIn(context)) return
      if (interactive) runCatching { ContextCompat.startForegroundService(context, Intent(context, NexusRecorderService::class.java)) }
        .onFailure { notifyResume(context) }
      else notifyResume(context)
    }

    fun notifyResume(context: Context) {
      channels(context)
      val open = PendingIntent.getActivity(context, 41, Intent(context, MainActivity::class.java).putExtra("nexusResumeRecorder", true)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      val resume = PendingIntent.getForegroundService(context, 42, Intent(context, NexusRecorderService::class.java).setAction(ACTION_RESUME),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      val n = NotificationCompat.Builder(context, ALERTS).setSmallIcon(android.R.drawable.ic_btn_speak_now)
        .setContentTitle("Nexus recorder is waiting").setContentText("Android needs one tap after a restart to use the microphone again.")
        .setContentIntent(open).addAction(0, "Resume recording", resume).setAutoCancel(true).setOngoing(false)
        .setCategory(NotificationCompat.CATEGORY_STATUS).build()
      runCatching { context.getSystemService(NotificationManager::class.java).notify(RESUME_NOTIFICATION, n) }
    }

    fun channels(context: Context) {
      if (Build.VERSION.SDK_INT < 26) return
      val m = context.getSystemService(NotificationManager::class.java)
      m.createNotificationChannel(NotificationChannel(CHANNEL, "Recorder", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Shown while Nexus records from the phone microphone"; setShowBadge(false) })
      m.createNotificationChannel(NotificationChannel(ALERTS, "Recorder alerts", NotificationManager.IMPORTANCE_DEFAULT).apply {
        description = "When recording needs your attention" })
    }

    fun iso(ms: Long): String = Instant.ofEpochMilli(ms).toString()
    fun startOfToday(): Long = Calendar.getInstance().apply { set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis

    fun status(context: Context): JSONObject {
      val s = instance
      val queue = NexusAudioQueue.get(context)
      return JSONObject()
        .put("permitted", permitted(context))
        .put("config", config(context))
        .put("quietHours", RecorderQuietHours.status(context))
        .put("running", s != null)
        .put("live", s?.liveState() ?: JSONObject.NULL)
        .put("queue", queue.summary(startOfToday()))
        .put("watch", WatchBridge.watchStatus(context) ?: JSONObject.NULL)
        .put("watchCommandId",NexusStore(context).cacheGet("watch-command")?:JSONObject.NULL)
        .put("liveSupported", LiveTranscriber.supported(context))
        .apply { s?.describe(this) }
    }
  }

  private class SpanText(val start: Long, var end: Long, val text: StringBuilder = StringBuilder()) {
    @Volatile var id: String? = null
  }

  private val main = Handler(Looper.getMainLooper())
  private val lock = Object()
  private val encoder = Executors.newSingleThreadExecutor { Thread(it, "NexusRecorderEncoder") }
  private lateinit var queue: NexusAudioQueue
  @Volatile private var settings = JSONObject()
  @Volatile private var quietHours: QuietHours? = null
  @Volatile private var stopping = false
  @Volatile private var recording = false
  @Volatile private var speaking = false
  @Volatile private var silenced = false
  @Volatile private var levelDb = -90.0
  @Volatile private var noiseDb = -55.0
  @Volatile private var lastError: String? = null
  @Volatile private var silencedSince = 0L
  private var thread: Thread? = null
  private var live: LiveTranscriber? = null
  private var sessionId = ""
  private var sessionStarted = 0L
  private var sequence = 0
  // Wall-clock anchor for sample positions, refreshed from AudioRecord timestamps.
  @Volatile private var anchorPos = 0L
  @Volatile private var anchorWall = 0L
  @Volatile private var position = 0L
  private val open = ArrayDeque<SpanText>()
  private var spanOpen = false // audio thread only
  private val lines = ArrayDeque<JSONObject>()
  private var lastLevelEvent = 0L
  private val dayFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US)
  private val timeFormat = SimpleDateFormat("HHmmss", Locale.US)
  private val tick = object : Runnable { override fun run() { refreshNotification();NexusWidget.refresh(this@NexusRecorderService);runCatching{WatchBridge.publish(this@NexusRecorderService)}; main.postDelayed(this, 30_000) } }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    queue = NexusAudioQueue.get(this)
    channels(this)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> { stop(this); if (instance == null) stopSelf(); return START_NOT_STICKY }
      ACTION_PAUSE -> { pause(this, intent.getIntExtra("minutes", 15)); if (instance != null) return START_STICKY }
      ACTION_RESUME -> configure(this, JSONObject().put("enabled", true).put("pausedUntil", 0L))
    }
    val c = config(this)
    quietHours = RecorderQuietHours.load(this)
    if (!c.optBoolean("enabled") || !permitted(this) || !signedIn(this)) { if (instance == null) stopSelf(); return START_NOT_STICKY }
    try {
      ServiceCompat.startForeground(this, NOTIFICATION, notification(c), if (Build.VERSION.SDK_INT >= 30) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0)
    } catch (e: Exception) {
      // Android refused the microphone from the background (Android 14+): wait for one tap.
      notifyResume(this); stopSelf(); return START_NOT_STICKY
    }
    getSystemService(NotificationManager::class.java).cancel(RESUME_NOTIFICATION)
    if (instance == null) begin(c)
    return START_STICKY
  }

  private fun begin(c: JSONObject) {
    instance = this
    settings = c
    stopping = false
    sessionId = UUID.randomUUID().toString()
    sessionStarted = System.currentTimeMillis()
    sequence = 0
    queue.addSession(sessionId, iso(sessionStarted), c.optString("classification", "personal"), "phone",
      c.optString("watchMode") != "off", null)
    if (c.optBoolean("liveDraft", true)) live = LiveTranscriber(this, ::onLive) { emit(JSONObject().put("type", "state")) }
      .also { it.preference = c.optString("liveLanguages", "auto") }
    thread = Thread({ record() }, "NexusRecorder").apply { start() }
    main.postDelayed(tick, 30_000)
    AudioUploadWorker.schedule(this)
    runCatching { WatchBridge.publish(this) }
    emit(JSONObject().put("type", "state"))
  }

  fun reconfigure(next: JSONObject) {
    settings = next
    live?.preference = next.optString("liveLanguages", "auto")
    synchronized(lock) { lock.notifyAll() }
    main.post { refreshNotification() }
    emit(JSONObject().put("type", "state"))
  }

  fun refreshQuietHours() {
    quietHours = RecorderQuietHours.load(this)
    synchronized(lock) { lock.notifyAll() }
    main.post { refreshNotification() }
    emit(JSONObject().put("type", "state"))
  }

  /** Graceful stop: close the microphone, encode the last span, end the session, then stop the service. */
  fun shutdown() {
    if (stopping) return
    stopping = true
    synchronized(lock) { lock.notifyAll() }
    Thread({
      runCatching { thread?.join(10_000) }
      encoder.shutdown()
      runCatching { encoder.awaitTermination(2, TimeUnit.MINUTES) }
      queue.endSession(sessionId, iso(System.currentTimeMillis()))
      AudioUploadWorker.schedule(this)
      live?.release()
      main.post {
        instance = null
        main.removeCallbacks(tick)
        runCatching { WatchBridge.publish(this) }
        emit(JSONObject().put("type", "state"))
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
      }
    }, "NexusRecorderStop").start()
  }

  override fun onDestroy() {
    if (!stopping) {
      // Killed without a stop request (system pressure or force stop of the service).
      stopping = true
      synchronized(lock) { lock.notifyAll() }
      runCatching { thread?.join(3_000) }
      encoder.shutdown()
      runCatching { encoder.awaitTermination(20, TimeUnit.SECONDS) }
      runCatching { queue.endSession(sessionId, iso(System.currentTimeMillis())) }
      live?.release()
      instance = null
      if (config(this).optBoolean("enabled")) notifyResume(this)
    }
    main.removeCallbacks(tick)
    NexusWidget.refresh(this)
    super.onDestroy()
  }

  override fun onTimeout(startId: Int, fgsType: Int) { shutdown() }

  // ---------------------------------------------------------------- capture thread

  private fun pausedUntil() = settings.optLong("pausedUntil", 0L)
  // Missing/invalid preferences pause capture until sync; never guess the owner's private hours.
  private fun quietBlocked() = quietHours?.active() != false

  private fun audioSource(): Int = when (settings.optString("micSource")) {
    "mic" -> MediaRecorder.AudioSource.MIC
    "camcorder" -> MediaRecorder.AudioSource.CAMCORDER
    "unprocessed" -> if (Build.VERSION.SDK_INT >= 24) MediaRecorder.AudioSource.UNPROCESSED else MediaRecorder.AudioSource.VOICE_RECOGNITION
    else -> MediaRecorder.AudioSource.VOICE_RECOGNITION
  }

  @Suppress("MissingPermission")
  private fun openRecorder(): AudioRecord? {
    val min = AudioRecord.getMinBufferSize(AacWriter.SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val size = maxOf(min * 4, AacWriter.SAMPLE_RATE * 2)
    for (source in listOf(audioSource(), MediaRecorder.AudioSource.VOICE_RECOGNITION, MediaRecorder.AudioSource.MIC).distinct()) {
      val r = runCatching { AudioRecord(source, AacWriter.SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size) }.getOrNull() ?: continue
      if (r.state == AudioRecord.STATE_INITIALIZED) return r
      r.release()
    }
    return null
  }

  private fun reanchor(record: AudioRecord, base: Long) {
    val ts = AudioTimestamp()
    if (Build.VERSION.SDK_INT >= 24 && record.getTimestamp(ts, AudioTimestamp.TIMEBASE_MONOTONIC) == AudioRecord.SUCCESS) {
      anchorWall = System.currentTimeMillis() - (System.nanoTime() - ts.nanoTime) / 1_000_000
      anchorPos = base + ts.framePosition
    } else {
      anchorWall = System.currentTimeMillis()
      anchorPos = position
    }
  }
  private fun wallOf(sample: Long) = anchorWall + (sample - anchorPos) / ChunkSegmenter.RATE

  private fun record() {
    Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
    val vad = VoiceActivity()
    val segmenter = ChunkSegmenter(keepSilence = settings.optBoolean("keepSilence"))
    val frame = ShortArray(FRAME)
    val preroll = ShortArray(ChunkSegmenter.RATE * 1000)
    var prerollHead = 0
    var liveOn = false
    var quietFrames = 0
    var failures = 0
    while (!stopping) {
      val until = pausedUntil()
      if (playbackActive || until > System.currentTimeMillis() || quietBlocked() || !settings.optBoolean("enabled", true)) {
        recording = false
        main.post { refreshNotification() }
        emit(JSONObject().put("type", "state"))
        synchronized(lock) { if (!stopping) lock.wait(minOf(60_000L - System.currentTimeMillis() % 60_000,
          if (pausedUntil() > System.currentTimeMillis()) maxOf(1L, pausedUntil() - System.currentTimeMillis()) else 60_000L)) }
        if (pausedUntil() in 1..System.currentTimeMillis()) configure(this, JSONObject().put("pausedUntil", 0L))
        continue
      }
      val record = openRecorder()
      if (record == null) {
        lastError = "The microphone could not be opened. Retrying."
        failures++
        synchronized(lock) { lock.wait(minOf(60_000L, 2_000L * failures)) }
        continue
      }
      segmenter.keepSilence = settings.optBoolean("keepSilence")
      val base = position
      try {
        record.startRecording()
        if (record.recordingState != AudioRecord.RECORDSTATE_RECORDING) throw IllegalStateException("Microphone is in use")
        recording = true
        lastError = null
        failures = 0
        main.post { refreshNotification() }
        emit(JSONObject().put("type", "state"))
        var frames = 0
        while (!stopping && !playbackActive && pausedUntil() <= System.currentTimeMillis() && !quietBlocked() && settings.optBoolean("enabled", true)) {
          val n = record.read(frame, 0, FRAME)
          // Drop a frame that straddled the boundary before it reaches storage or live transcription.
          if (quietBlocked() || playbackActive) break
          if (n <= 0) { if (n == AudioRecord.ERROR_DEAD_OBJECT || n == AudioRecord.ERROR_INVALID_OPERATION) break else continue }
          if (frames++ % 500 == 0) reanchor(record, base)
          val speech = vad.process(frame, n)
          levelDb = vad.levelDb; noiseDb = vad.noiseDb
          if (vad.silenced != silenced) { silenced = vad.silenced; silencedSince = System.currentTimeMillis(); main.post { refreshNotification() } }
          val spans = segmenter.push(frame, n, speech, vad.silenced)
          position = segmenter.position
          speaking = segmenter.speaking
          // Live draft: feed the recognizer during speech plus 3 s of hangover.
          live?.let { l ->
            if (speech) {
              quietFrames = 0
              if (!liveOn) {
                liveOn = true
                val pre = ShortArray(preroll.size)
                for (i in pre.indices) pre[i] = preroll[(prerollHead + i) % preroll.size]
                l.begin(pre, pre.size, segmenter.position - n)
              }
            } else if (liveOn && ++quietFrames > 150) { liveOn = false; l.end() }
            if (liveOn) l.feed(frame, n, segmenter.position)
          }
          for (i in 0 until n) { preroll[prerollHead] = frame[i]; prerollHead = (prerollHead + 1) % preroll.size }
          if (segmenter.speaking && !spanOpen) { spanOpen = true; synchronized(open) { open.addLast(SpanText(segmenter.position - n, Long.MAX_VALUE)) } }
          for (span in spans) handle(span)
          val now = System.currentTimeMillis()
          if (listener != null && now - lastLevelEvent > 250) {
            lastLevelEvent = now
            emit(JSONObject().put("type", "level").put("level", levelDb).put("noise", noiseDb).put("speech", speech).put("speaking", speaking).put("silenced", silenced))
          }
        }
      } catch (e: Exception) {
        lastError = "Microphone: " + (e.message ?: e.javaClass.simpleName)
        failures++
      } finally {
        runCatching { record.stop() }
        record.release()
        recording = false
        if (liveOn) { liveOn = false; live?.end() }
        preroll.fill(0); prerollHead = 0
        segmenter.flush()?.let { handle(it) }
        position = segmenter.position
      }
      if (failures > 0 && !stopping) synchronized(lock) { lock.wait(minOf(60_000L, 2_000L * failures)) }
    }
    recording = false
  }

  // ---------------------------------------------------------------- spans → queue

  private fun handle(span: ChunkSegmenter.Span) {
    val durationMs = (span.samples / ChunkSegmenter.RATE).toInt()
    if (durationMs < 1) return
    val startWall = wallOf(span.startSample)
    val id = UUID.randomUUID().toString()
    val seq = sequence++
    val isSpeech = span is ChunkSegmenter.Speech
    if (isSpeech) spanOpen = false
    val textRef: SpanText? = if (isSpeech) synchronized(open) {
      val ref = open.firstOrNull { it.end == Long.MAX_VALUE } ?: SpanText(span.startSample, 0).also { open.addLast(it) }
      ref.end = span.startSample + span.samples
      ref.id = id
      while (open.size > 6) open.removeFirst()
      ref
    } else null
    val pcm = span.pcm
    val length = span.pcmLength
    val row = JSONObject().put("id", id).put("sessionId", sessionId).put("source", "phone").put("sequence", seq)
      .put("startedAt", iso(startWall)).put("startedMs", startWall).put("durationMs", durationMs)
      .put("speechRatio", if (span is ChunkSegmenter.Speech) span.speechRatio.coerceIn(0.0, 1.0) else 0.0)
      .put("silent", !isSpeech).put("silencedMs", (span.silencedSamples / ChunkSegmenter.RATE).toInt())
    val bitRate = settings.optInt("bitRate", 48000)
    submit {
      try {
        if (pcm != null && length > 0) {
          if (filesDir.usableSpace < 150L * 1024 * 1024) lastError = "Phone storage is almost full; audio is not being saved"
          else {
            val folder = NexusAudioQueue.folder(this, dayFormat.format(Date(startWall)))
            val file = File(folder, "${timeFormat.format(Date(startWall))}_phone_${"%05d".format(seq)}_${id.take(8)}.m4a")
            AacWriter.encode(pcm, length, file, bitRate)
            row.put("path", file.path).put("sha256", AacWriter.sha256(file)).put("size", file.length())
          }
        }
        if (textRef != null) {
          // Late recognizer results for this span still arrive for a few seconds; upload waits for them.
          synchronized(open) { if (textRef.text.isNotEmpty()) row.put("phoneText", textRef.text.toString()) }
          live?.detectedLanguage?.let { row.put("phoneLanguage", it) }
          if (live != null) row.put("notBefore", System.currentTimeMillis() + 6_000)
        }
        queue.add(row)
        AudioUploadWorker.schedule(this, if (textRef != null && live != null) 7_000 else 0)
        emit(JSONObject().put("type", "chunk").put("id", id).put("silent", !isSpeech).put("durationMs", durationMs))
      } catch (e: Exception) {
        lastError = "Saving a recording failed: " + (e.message ?: e.javaClass.simpleName)
      }
    }
  }

  private fun onLive(result: LiveTranscriber.Result) {
    if (!result.final) { emit(JSONObject().put("type", "partial").put("text", result.text)); return }
    val at = System.currentTimeMillis()
    synchronized(lines) {
      lines.addLast(JSONObject().put("text", result.text).put("at", at).put("language", result.language ?: JSONObject.NULL))
      while (lines.size > 40) lines.removeFirst()
    }
    emit(JSONObject().put("type", "final").put("text", result.text).put("at", at).put("language", result.language ?: JSONObject.NULL))
    // Attribute the text to the span that contains the latest audio the recognizer received.
    val target = synchronized(open) {
      open.lastOrNull { result.position > it.start && result.position <= it.end } ?: open.lastOrNull { it.end == Long.MAX_VALUE } ?: open.lastOrNull()
    } ?: return
    val id = synchronized(open) {
      if (target.text.isNotEmpty()) target.text.append(' ')
      target.text.append(result.text)
      target.id
    }
    // The span was already queued: append while it is still waiting for upload.
    if (id != null) submit { runCatching { queue.appendPhoneText(id, result.text) } }
  }

  private fun submit(job: () -> Unit) {
    try { encoder.execute(job) } catch (_: java.util.concurrent.RejectedExecutionException) { lastError = "A recording finished after the recorder stopped" }
  }

  // ---------------------------------------------------------------- status & notification

  fun liveState(): JSONObject = JSONObject()
    .put("status", live?.status() ?: "off")
    .put("languages", JSONArray(live?.languages ?: emptyList<String>()))
    .put("detected", live?.detectedLanguage ?: JSONObject.NULL)
    .put("lines", synchronized(lines) { JSONArray(lines.toList()) })

  fun describe(out: JSONObject) {
    out.put("recording", recording).put("speaking", speaking).put("silenced", silenced).put("level", levelDb).put("noise", noiseDb)
      .put("sessionId", sessionId).put("sessionStartedAt", sessionStarted).put("pausedUntil", pausedUntil())
      .put("lastError", lastError ?: JSONObject.NULL)
      .put("playbackActive",playbackActive)
  }

  private fun emit(event: JSONObject) { listener?.let { l -> runCatching { l(event.toString()) } };if(event.optString("type") in listOf("state","chunk"))NexusWidget.refresh(this) }

  private fun refreshNotification() {
    if (instance == null) return
    runCatching { getSystemService(NotificationManager::class.java).notify(NOTIFICATION, notification(settings)) }
  }

  private fun notification(c: JSONObject): Notification {
    val until = c.optLong("pausedUntil", 0L)
    val paused = until > System.currentTimeMillis()
    val summary = runCatching { queue.summary(startOfToday()) }.getOrNull()
    val today = summary?.let { "${minutes(it.optLong("todayMs"))} today · ${minutes(it.optLong("todaySpeechMs"))} speech" } ?: ""
    val title = when {
      playbackActive -> "Recording paused during audio playback"
      quietHours == null -> "Recording paused: waiting for quiet hours settings"
      quietHours?.active() == true -> "Recording paused: quiet hours"
      paused -> "Recording paused until " + android.text.format.DateFormat.getTimeFormat(this).format(Date(until))
      silenced && System.currentTimeMillis() - silencedSince > 5_000 -> "Microphone in use by a call or another app"
      lastError != null && !recording -> "Recorder needs attention"
      else -> "Nexus is recording"
    }
    val text = listOfNotNull(lastError?.takeIf { !recording }, today.ifEmpty { null }).joinToString(" · ").ifEmpty { "Speech is saved and transcribed by your Nexus server." }
    val open = PendingIntent.getActivity(this, 40, Intent(this, MainActivity::class.java).putExtra("nexusOpen", "Recorder"),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    fun action(code: Int, action: String, minutes: Int = 0) = PendingIntent.getService(this, code,
      Intent(this, NexusRecorderService::class.java).setAction(action).putExtra("minutes", minutes),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val b = NotificationCompat.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle(title).setContentText(text).setContentIntent(open).setOngoing(true).setSilent(true).setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE).setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
    if (!quietBlocked()) {
      if (paused) b.addAction(0, "Resume", action(43, ACTION_RESUME))
      else { b.addAction(0, "Pause 15 min", action(44, ACTION_PAUSE, 15)); b.addAction(0, "Pause 1 h", action(45, ACTION_PAUSE, 60)) }
    }
    b.addAction(0, "Stop", action(46, ACTION_STOP))
    return b.build()
  }

  private fun minutes(ms: Long): String { val m = ms / 60_000; return if (m >= 60) "${m / 60} h ${m % 60} min" else "$m min" }
}
