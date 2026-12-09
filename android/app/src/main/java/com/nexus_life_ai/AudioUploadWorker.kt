package com.nexus_life_ai

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.nexus_life_ai.audio.AacWriter
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/**
 * Sends queued recorder chunks (phone and watch) to the Nexus server in recording order. Each request
 * is one envelope: 4-byte big-endian metadata length, UTF-8 JSON metadata, then the M4A bytes. Uploads
 * are idempotent on the server, so a retry after a lost response is harmless.
 */
class AudioUploadWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  companion object {
    private const val NAME = "nexus-audio-upload"
    const val CONTENT_TYPE = "application/vnd.nexus.audio-chunk"

    fun schedule(context: Context, delayMs: Long = 0) {
      val wifiOnly = NexusRecorderService.config(context).optBoolean("wifiOnly")
      val request = OneTimeWorkRequestBuilder<AudioUploadWorker>()
        .setConstraints(Constraints.Builder().setRequiredNetworkType(if (wifiOnly) NetworkType.UNMETERED else NetworkType.CONNECTED).build())
        .setInitialDelay(delayMs.coerceAtLeast(0), TimeUnit.MILLISECONDS)
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
        .build()
      WorkManager.getInstance(context).enqueueUniqueWork(NAME, ExistingWorkPolicy.APPEND_OR_REPLACE, request)
    }
  }

  private enum class Outcome { DONE, AUTH, RETRY, REJECT, OFFLINE }
  private class Reply(val outcome: Outcome, val stored: String = "", val error: String = "")

  private val store = NexusStore(applicationContext)
  private val queue = NexusAudioQueue.get(applicationContext)

  override fun doWork(): Result {
    var session = store.secureGet("nexus_session")?.let { JSONObject(it) } ?: return Result.success() // signed out: keep everything
    val deadline = System.currentTimeMillis() + 8 * 60_000
    var refreshed = false
    while (!isStopped && System.currentTimeMillis() < deadline) {
      val row = queue.next(System.currentTimeMillis()) ?: break
      var reply = send(session, row)
      if (reply.outcome == Outcome.AUTH && !refreshed) {
        refreshed = true
        session = runCatching { JSONObject(PersonalDevice(applicationContext, store).connect()) }.getOrNull() ?: return Result.retry()
        reply = send(session, row)
      }
      val attempts = row.optInt("attempts") + 1
      when (reply.outcome) {
        Outcome.DONE -> queue.uploaded(row.getString("id"), reply.stored)
        Outcome.REJECT -> if (attempts >= 3) queue.reject(row.getString("id"), reply.error) else queue.retry(row.getString("id"), attempts, reply.error)
        Outcome.RETRY -> queue.retry(row.getString("id"), attempts, reply.error)
        Outcome.AUTH -> { queue.retry(row.getString("id"), attempts, "Reconnect this phone to Nexus"); return Result.retry() }
        Outcome.OFFLINE -> { queue.retry(row.getString("id"), attempts, reply.error); return Result.retry() }
      }
    }
    for ((id, endedAt) in queue.unsyncedStops()) {
      val code = runCatching { post(session, "/api/audio/sessions/$id/stop", "application/json", JSONObject().put("endedAt", endedAt).toString().toByteArray()).first }.getOrDefault(0)
      if (code in 200..299 || code == 404) queue.stopSynced(id)
    }
    runCatching { queue.cleanup(NexusRecorderService.config(applicationContext).optInt("localKeepDays", 2)) }
    // Rows that are waiting (late draft text, backoff) get their own wake-up.
    queue.nextDue()?.let { due -> schedule(applicationContext, due - System.currentTimeMillis() + 500) }
    return Result.success()
  }

  private fun meta(row: JSONObject, hasAudio: Boolean): JSONObject {
    val m = JSONObject()
    for (key in listOf("id", "sessionId", "source", "sequence", "startedAt", "durationMs", "speechRatio", "silent", "silencedMs", "phoneLanguage"))
      if (row.has(key)) m.put(key, row.get(key))
    row.optString("phoneText").takeIf { it.isNotBlank() }?.let { m.put("phoneText", it.take(60000)) }
    if (hasAudio) m.put("mediaType", AacWriter.MEDIA_TYPE).put("sha256", row.getString("sha256"))
    queue.session(row.getString("sessionId"))?.let { m.put("session", it) }
    return m
  }

  private fun send(session: JSONObject, row: JSONObject): Reply {
    val file = row.optString("path").takeIf { it.isNotEmpty() }?.let { File(it) }?.takeIf { it.exists() && row.has("sha256") }
    if (file == null && !row.optBoolean("silent")) return Reply(Outcome.REJECT, error = "The audio file for this chunk is missing on the phone")
    val json = meta(row, file != null).toString().toByteArray(Charsets.UTF_8)
    val (code, body) = try {
      post(session, "/api/audio/chunks", CONTENT_TYPE, json, file)
    } catch (e: IOException) { return Reply(Outcome.OFFLINE, error = "Server unreachable: " + (e.message ?: e.javaClass.simpleName)) }
    return when {
      code in 200..299 -> Reply(Outcome.DONE, stored = runCatching { JSONObject(body).optString("stored", "unknown") }.getOrDefault("unknown"))
      code == 401 -> Reply(Outcome.AUTH)
      code == 408 || code == 429 -> Reply(Outcome.RETRY, error = "Server busy: " + message(body, code))
      // Checksum and conflict answers are retried twice (transit damage, a concurrent save) before parking.
      code in 400..499 -> Reply(Outcome.REJECT, error = "Server: " + message(body, code))
      else -> Reply(Outcome.OFFLINE, error = "Server: " + message(body, code))
    }
  }

  private fun message(body: String, code: Int) = runCatching { JSONObject(body).optJSONObject("error")?.optString("message") ?: JSONObject(body).optString("message") }
    .getOrNull()?.takeIf { it.isNotBlank() }?.take(200) ?: "HTTP $code"

  private fun post(session: JSONObject, path: String, type: String, head: ByteArray, file: File? = null): Pair<Int, String> {
    val url = URL(session.getString("baseUrl").trimEnd('/') + path)
    require(url.protocol == "https" || (BuildConfig.DEBUG && url.protocol == "http")) { "Use HTTPS for your Nexus connection" }
    val conn = url.openConnection() as HttpURLConnection
    try {
      conn.instanceFollowRedirects = false
      conn.connectTimeout = 15_000
      conn.readTimeout = 120_000
      conn.requestMethod = "POST"
      conn.doOutput = true
      conn.setRequestProperty("Authorization", "Bearer " + session.getString("token"))
      conn.setRequestProperty("X-Nexus-Client", "android")
      conn.setRequestProperty("Content-Type", type)
      val envelope = type == CONTENT_TYPE
      val length = (if (envelope) 4 else 0) + head.size + (file?.length() ?: 0L)
      conn.setFixedLengthStreamingMode(length)
      conn.outputStream.use { out ->
        if (envelope) out.write(byteArrayOf((head.size ushr 24).toByte(), (head.size ushr 16).toByte(), (head.size ushr 8).toByte(), head.size.toByte()))
        out.write(head)
        file?.inputStream()?.use { it.copyTo(out, 65536) }
      }
      val code = conn.responseCode
      val text = (if (code >= 400) conn.errorStream else conn.inputStream)?.bufferedReader()?.use { it.readText().take(4000) } ?: ""
      return code to text
    } finally { conn.disconnect() }
  }
}
