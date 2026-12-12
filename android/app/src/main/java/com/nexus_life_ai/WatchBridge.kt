package com.nexus_life_ai

import android.content.Context
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import com.nexus_life_ai.audio.AacWriter
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.time.Instant
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * Galaxy Watch link over the Wear OS Data Layer (same package and signing key on both devices).
 *  - phone → watch  /nexus/phone/recorder      recorder state the watch follows
 *  - watch → phone  /nexus/audio/clip/<id>     one speech clip (Asset) plus JSON metadata
 *  - watch → phone  /nexus/watch/status        watch recorder health
 * Deleting a clip's data item is the receipt: the watch then deletes its local copy.
 */
object WatchBridge {
  const val STATE = "/nexus/phone/recorder"
  const val CLIP = "/nexus/audio/clip/"
  const val STATUS = "/nexus/watch/status"
  const val INTELLIGENCE = "/nexus/phone/intelligence"
  const val REQUEST = "/nexus/watch/request/"

  fun publishIntelligence(context:Context,value:JSONObject){
    val request=PutDataMapRequest.create(INTELLIGENCE).apply{dataMap.putString("value",value.toString())}.asPutDataRequest().setUrgent()
    Wearable.getDataClient(context).putDataItem(request)
  }

  fun publish(context: Context) {
    val c = NexusRecorderService.config(context)
    val s = NexusRecorderService.instance
    val health=NexusRecorderService.status(context)
    val state = JSONObject()
      .put("enabled", c.optBoolean("enabled")).put("running", s != null)
      .put("pausedUntil", c.optLong("pausedUntil")).put("watchMode", c.optString("watchMode", "follow"))
      .put("quietHours", RecorderQuietHours.status(context))
      .put("recording",health.optBoolean("recording")).put("silenced",health.optBoolean("silenced"))
      .put("noise",health.optDouble("noise",0.0)).put("level",health.optDouble("level",-90.0)).put("speaking",health.optBoolean("speaking"))
      .put("playbackActive",NexusRecorderService.playbackActive)
      .put("classification", c.optString("classification", "personal")).put("at", System.currentTimeMillis())
    val control=JSONObject().put("enabled",c.optBoolean("enabled")).put("pausedUntil",c.optLong("pausedUntil")).put("watchMode",c.optString("watchMode","follow")).put("quietHours",RecorderQuietHours.status(context).apply{remove("active")}).put("playbackActive",NexusRecorderService.playbackActive).toString()
    val commandId=java.security.MessageDigest.getInstance("SHA-256").digest(control.toByteArray()).joinToString(""){"%02x".format(it)}
    state.put("commandId",commandId)
    NexusStore(context).cacheSet("watch-command",commandId)
    val request = PutDataMapRequest.create(STATE).apply { dataMap.putString("state", state.toString()) }.asPutDataRequest().setUrgent()
    Wearable.getDataClient(context).putDataItem(request)
  }

  fun watchStatus(context: Context): JSONObject? = NexusStore(context).cacheGet("watch_status")?.let { runCatching { JSONObject(it) }.getOrNull() }

  /** Imports one watch clip into the upload queue; true when it is safely stored (or already was). */
  fun importClip(context: Context, meta: JSONObject, open: () -> java.io.InputStream): Boolean {
    val queue = NexusAudioQueue.get(context)
    val id = meta.getString("id")
    if (queue.has(id)) return true
    val session = meta.optJSONObject("session")
    val sessionId = meta.getString("sessionId")
    if (session != null) queue.addSession(sessionId, session.getString("startedAt"), session.optString("classification", "personal"), "watch", true, null)
    val startedMs = Instant.parse(meta.getString("startedAt")).toEpochMilli()
    val day = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(startedMs))
    val seq = meta.getInt("sequence")
    val file = File(NexusAudioQueue.folder(context, day), "${SimpleDateFormat("HHmmss", Locale.US).format(Date(startedMs))}_watch_${"%05d".format(seq)}_${id.take(8)}.m4a")
    val temporary = File(file.path + ".part")
    open().use { input -> temporary.outputStream().use { input.copyTo(it, 65536) } }
    val hash = AacWriter.sha256(temporary)
    if (hash != meta.getString("sha256")) { temporary.delete(); return false }
    if (file.exists()) file.delete()
    check(temporary.renameTo(file)) { "Could not store the watch recording" }
    queue.add(JSONObject().put("id", id).put("sessionId", sessionId).put("source", "watch").put("sequence", seq)
      .put("startedAt", meta.getString("startedAt")).put("startedMs", startedMs).put("durationMs", meta.getInt("durationMs"))
      .put("speechRatio", meta.optDouble("speechRatio", 0.0)).put("silent", false).put("silencedMs", meta.optInt("silencedMs", 0))
      .put("path", file.path).put("sha256", hash).put("size", file.length()))
    AudioUploadWorker.schedule(context)
    return true
  }
}

class NexusWearListener : WearableListenerService() {
  override fun onDataChanged(events: DataEventBuffer) {
    val client = Wearable.getDataClient(this)
    for (event in events) {
      if (event.type != DataEvent.TYPE_CHANGED) continue
      val item = event.dataItem
      val path = item.uri.path ?: continue
      try {
        val map = DataMapItem.fromDataItem(item).dataMap
        when {
          path.startsWith(WatchBridge.REQUEST) -> {
            val value=JSONObject(map.getString("value")?:continue)
            val id=value.getString("id")
            require(id.matches(Regex("[0-9a-f-]{36}"))&&path==WatchBridge.REQUEST+id)
            require(value.toString().length<8000)
            NexusStore(this).cacheSet("watch-request:$id",value.toString())
            Tasks.await(client.deleteDataItems(item.uri),30,TimeUnit.SECONDS)
            NexusCompanionWorker.enqueue(this)
          }
          path.startsWith(WatchBridge.CLIP) -> {
            val meta = JSONObject(map.getString("meta") ?: continue)
            val asset = map.getAsset("audio") ?: continue
            val stored = WatchBridge.importClip(this, meta) {
              Tasks.await(client.getFdForAsset(asset), 60, TimeUnit.SECONDS).inputStream
            }
            if (stored) Tasks.await(client.deleteDataItems(item.uri), 30, TimeUnit.SECONDS)
          }
          path == WatchBridge.STATUS -> {
            val status = JSONObject(map.getString("status") ?: continue).put("receivedAt", System.currentTimeMillis())
            NexusStore(this).cacheSet("watch_status", status.toString())
            NexusWidget.refresh(this)
            val queue = NexusAudioQueue.get(this)
            status.optJSONArray("endedSessions")?.let { ended ->
              for (i in 0 until ended.length()) ended.optJSONObject(i)?.let { queue.endSession(it.getString("id"), it.getString("endedAt")) }
            }
            AudioUploadWorker.schedule(this)
          }
        }
      } catch (_: Exception) {
        // The data item stays on the watch and is offered again on the next change or reconnect.
      }
    }
  }
}
