package com.nexus_life_ai

import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import java.io.IOException
import java.io.OutputStream
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.Executors

/**
 * On-device live draft of what the recorder hears (Android 13+). The recorder owns the microphone,
 * so speech is streamed to the system on-device recognizer through a pipe (EXTRA_AUDIO_SOURCE) in a
 * segmented session per speech period. Never blocks the audio thread: frames are offered to a bounded
 * queue and dropped if the recognizer falls behind. The server transcript remains authoritative.
 */
class LiveTranscriber(private val context: Context, private val onResult: (Result) -> Unit, private val onState: (String) -> Unit) {
  /** [position] is the recorder sample position the recognizer had received when the text arrived. */
  data class Result(val text: String, val final: Boolean, val language: String?, val position: Long)

  companion object {
    fun supported(context: Context) = Build.VERSION.SDK_INT >= 33 && runCatching { SpeechRecognizer.isOnDeviceRecognitionAvailable(context) }.getOrDefault(false)
  }

  private sealed class Item
  private class Frame(val pcm: ShortArray, val end: Long) : Item()
  private object Begin : Item()
  private object End : Item()

  private val main = Handler(Looper.getMainLooper())
  private val queue = ArrayBlockingQueue<Item>(500)
  private val backlog = ArrayDeque<Frame>()
  @Volatile private var current: OutputStream? = null
  @Volatile private var wanted = false
  @Volatile private var written = 0L
  @Volatile var disabled: String? = null
    private set
  @Volatile var languages: List<String> = emptyList()
    private set
  @Volatile var detectedLanguage: String? = null
    private set
  /** "auto" picks installed on-device English and Arabic models; otherwise a comma-separated BCP-47 list. */
  @Volatile var preference = "auto"
  @Volatile var dropped = 0L
    private set
  private var recognizer: SpeechRecognizer? = null
  private var readSide: ParcelFileDescriptor? = null
  private var running = false
  private var failures = 0
  private var downloadRequested = false
  private var sessionStarted = 0L
  private val writer = Thread({ writeLoop() }, "NexusLiveWriter").apply { isDaemon = true; priority = Thread.NORM_PRIORITY + 1 }
  private val watchdog = Runnable { if (running && !wanted) { runCatching { recognizer?.cancel() }; finish() } }

  init {
    if (!supported(context)) disabled = if (Build.VERSION.SDK_INT < 33) "Android 13 or newer is needed for a live draft" else "This phone has no on-device speech recognizer"
    else { writer.start(); main.post { probeLanguages() } }
  }

  // ---- audio thread ----
  fun begin(preroll: ShortArray?, prerollLength: Int, position: Long) {
    if (disabled != null) return
    offer(Begin)
    if (preroll != null && prerollLength > 0) offer(Frame(preroll.copyOf(prerollLength), position))
  }
  fun feed(frame: ShortArray, count: Int, position: Long) { if (disabled == null && wanted) offer(Frame(frame.copyOf(count), position)) }
  fun end() { if (disabled == null) offer(End) }
  private fun offer(item: Item) {
    if (item is Begin) wanted = true else if (item is End) wanted = false
    if (!queue.offer(item)) { dropped++; if (item !is Frame) { queue.clear(); queue.offer(item) } }
  }

  // ---- writer thread ----
  private fun writeLoop() {
    val bytes = ByteArray(640)
    while (true) {
      val item = try { queue.take() } catch (_: InterruptedException) { return }
      when (item) {
        is Begin -> { backlog.clear(); main.post { ensureSession() } }
        is End -> { flushBacklog(bytes); closeCurrent() }
        is Frame -> {
          if (current == null) { backlog.addLast(item); while (backlog.size > 100) backlog.removeFirst(); continue }
          flushBacklog(bytes); write(item, bytes)
        }
      }
    }
  }
  private fun flushBacklog(bytes: ByteArray) { while (backlog.isNotEmpty() && current != null) write(backlog.removeFirst(), bytes) }
  private fun write(frame: Frame, scratch: ByteArray) {
    val out = current ?: return
    val buf = if (scratch.size >= frame.pcm.size * 2) scratch else ByteArray(frame.pcm.size * 2)
    for (i in frame.pcm.indices) { val v = frame.pcm[i].toInt(); buf[2 * i] = v.toByte(); buf[2 * i + 1] = (v shr 8).toByte() }
    try { out.write(buf, 0, frame.pcm.size * 2); written = frame.end }
    catch (_: IOException) { closeCurrent() } // the recognizer ended its session; main restarts it while speech continues
  }
  private fun closeCurrent() { val out = current; current = null; runCatching { out?.close() } }

  // ---- main thread ----
  private fun probeLanguages() {
    if (Build.VERSION.SDK_INT < 33) return
    val probe = runCatching { SpeechRecognizer.createOnDeviceSpeechRecognizer(context) }.getOrNull() ?: return
    probe.checkRecognitionSupport(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH), Executors.newSingleThreadExecutor(), object : RecognitionSupportCallback {
      override fun onSupportResult(support: RecognitionSupport) {
        main.post {
          runCatching { probe.destroy() }
          val installed = support.installedOnDeviceLanguages + support.pendingOnDeviceLanguages
          val supportedList = support.supportedOnDeviceLanguages
          val chosen = if (preference != "auto") preference.split(",").map { it.trim() }.filter { it.isNotEmpty() }
            else listOfNotNull(installed.firstOrNull { it.startsWith("en") } ?: "en-US", installed.firstOrNull { it.startsWith("ar") })
          languages = chosen
          // Ask the system once to download a missing English/Arabic on-device model.
          val missing = chosen.filter { it !in installed && it in supportedList } + if (preference == "auto" && installed.none { it.startsWith("ar") })
            listOfNotNull(supportedList.firstOrNull { it == "ar-EG" } ?: supportedList.firstOrNull { it.startsWith("ar") }) else emptyList()
          if (missing.isNotEmpty() && !downloadRequested) {
            downloadRequested = true
            for (language in missing.distinct()) runCatching {
              recognizer().triggerModelDownload(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE, language))
            }
          }
          onState("languages")
        }
      }
      override fun onError(error: Int) { main.post { runCatching { probe.destroy() }; languages = listOf("en-US"); onState("languages") } }
    })
  }

  private fun recognizer(): SpeechRecognizer = recognizer ?: SpeechRecognizer.createOnDeviceSpeechRecognizer(context).also {
    it.setRecognitionListener(listener); recognizer = it
  }

  private fun ensureSession() {
    if (!wanted || running || disabled != null || Build.VERSION.SDK_INT < 33) return
    val pipe = try { ParcelFileDescriptor.createPipe() } catch (e: IOException) { fail("pipe"); return }
    val primary = languages.firstOrNull() ?: "en-US"
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE, primary)
      .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
      .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
      .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, pipe[0])
      .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
      .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
      .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, 16000)
      .putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE)
    if (Build.VERSION.SDK_INT >= 34 && languages.size > 1) {
      val allowed = ArrayList(languages)
      intent.putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_DETECTION, true)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_DETECTION_ALLOWED_LANGUAGES, allowed)
        .putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_SWITCH, RecognizerIntent.LANGUAGE_SWITCH_BALANCED)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES, allowed)
    }
    try {
      recognizer().startListening(intent)
      readSide = pipe[0]
      running = true
      sessionStarted = System.currentTimeMillis()
      current = ParcelFileDescriptor.AutoCloseOutputStream(pipe[1])
    } catch (e: Exception) {
      runCatching { pipe[0].close() }; runCatching { pipe[1].close() }
      fail("start: ${e.javaClass.simpleName}")
    }
  }

  private fun finish() {
    main.removeCallbacks(watchdog)
    running = false
    closeCurrent()
    runCatching { readSide?.close() }; readSide = null
    if (wanted) main.postDelayed({ ensureSession() }, 150) else main.postDelayed(watchdog, 0)
  }

  private fun fail(reason: String) {
    failures++
    if (failures >= 5 && System.currentTimeMillis() - sessionStarted < 60_000) {
      disabled = "Live draft stopped after repeated recognizer errors ($reason). Server transcription continues."
      wanted = false; closeCurrent(); queue.clear()
      runCatching { recognizer?.destroy() }; recognizer = null
      onState("disabled")
    }
  }

  private fun texts(bundle: Bundle?) = bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim().orEmpty()

  private val listener = object : RecognitionListener {
    override fun onReadyForSpeech(params: Bundle?) {}
    override fun onBeginningOfSpeech() {}
    override fun onRmsChanged(rmsdB: Float) {}
    override fun onBufferReceived(buffer: ByteArray?) {}
    override fun onEvent(eventType: Int, params: Bundle?) {}
    override fun onEndOfSpeech() { if (!wanted) { main.removeCallbacks(watchdog); main.postDelayed(watchdog, 20_000) } }
    override fun onPartialResults(partialResults: Bundle?) {
      val text = texts(partialResults); if (text.isNotEmpty()) onResult(Result(text, false, detectedLanguage, written))
    }
    override fun onSegmentResults(segmentResults: Bundle) {
      failures = 0
      val text = texts(segmentResults); if (text.isNotEmpty()) onResult(Result(text, true, detectedLanguage, written))
    }
    override fun onResults(results: Bundle?) {
      failures = 0
      val text = texts(results); if (text.isNotEmpty()) onResult(Result(text, true, detectedLanguage, written))
      finish()
    }
    override fun onEndOfSegmentedSession() { finish() }
    override fun onLanguageDetection(results: Bundle) {
      results.getString(SpeechRecognizer.DETECTED_LANGUAGE)?.let { detectedLanguage = it }
    }
    override fun onError(error: Int) {
      when (error) {
        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT, SpeechRecognizer.ERROR_CLIENT -> {}
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> { runCatching { recognizer?.cancel() } }
        SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> {
          if (languages.size > 1) languages = languages.drop(1) else fail("language $error")
        }
        else -> fail("error $error")
      }
      finish()
    }
  }

  fun status(): String = disabled ?: when { running -> "listening" ; else -> "ready" }

  fun release() {
    wanted = false
    writer.interrupt()
    closeCurrent()
    main.post { main.removeCallbacks(watchdog); runCatching { recognizer?.destroy() }; recognizer = null; runCatching { readSide?.close() }; readSide = null; running = false }
  }
}
