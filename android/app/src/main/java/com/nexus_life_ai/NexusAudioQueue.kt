package com.nexus_life_ai

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Local outbox for recorder chunks (phone and watch). Audio files live in app-private storage
 * until the server confirms it archived them; on-device transcript text is sealed with the
 * app's Keystore key like the rest of the offline cache.
 */
class NexusAudioQueue(private val context: Context) : SQLiteOpenHelper(context, "nexus-audio.db", null, 1) {
  companion object {
    fun folder(context: Context, day: String) = File(context.filesDir, "recordings/$day").apply { mkdirs() }
    @Volatile private var shared: NexusAudioQueue? = null
    fun get(context: Context): NexusAudioQueue = shared ?: synchronized(this) { shared ?: NexusAudioQueue(context.applicationContext).also { shared = it } }
  }
  private val store by lazy { NexusStore(context) }

  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL("CREATE TABLE sessions (id TEXT PRIMARY KEY, started_at TEXT NOT NULL, classification TEXT NOT NULL, device TEXT NOT NULL, watch INTEGER NOT NULL, phone_language TEXT, ended_at TEXT, stop_synced INTEGER NOT NULL DEFAULT 0)")
    db.execSQL("CREATE TABLE chunks (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, source TEXT NOT NULL, sequence INTEGER NOT NULL, started_at TEXT NOT NULL, started_ms INTEGER NOT NULL, duration_ms INTEGER NOT NULL, speech_ratio REAL NOT NULL, silent INTEGER NOT NULL, silenced_ms INTEGER NOT NULL, path TEXT, sha256 TEXT, size INTEGER NOT NULL DEFAULT 0, phone_text TEXT, phone_language TEXT, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, next_attempt INTEGER NOT NULL DEFAULT 0, error TEXT, stored TEXT, uploaded_at INTEGER, created INTEGER NOT NULL)")
    db.execSQL("CREATE INDEX chunks_pending ON chunks(status, next_attempt)")
    db.execSQL("CREATE INDEX chunks_time ON chunks(started_ms)")
  }
  override fun onUpgrade(db: SQLiteDatabase, old: Int, new: Int) { throw IllegalStateException("An explicit audio queue migration is required") }

  @Synchronized fun addSession(id: String, startedAt: String, classification: String, device: String, watch: Boolean, phoneLanguage: String?) {
    writableDatabase.insertWithOnConflict("sessions", null, ContentValues().apply {
      put("id", id); put("started_at", startedAt); put("classification", classification); put("device", device)
      put("watch", if (watch) 1 else 0); put("phone_language", phoneLanguage)
    }, SQLiteDatabase.CONFLICT_IGNORE)
  }
  @Synchronized fun endSession(id: String, endedAt: String) {
    writableDatabase.update("sessions", ContentValues().apply { put("ended_at", endedAt) }, "id=? AND ended_at IS NULL", arrayOf(id))
  }
  @Synchronized fun session(id: String): JSONObject? = readableDatabase.rawQuery("SELECT started_at,classification,device,watch,phone_language FROM sessions WHERE id=?", arrayOf(id)).use {
    if (!it.moveToFirst()) null else JSONObject().put("startedAt", it.getString(0)).put("classification", it.getString(1))
      .put("device", it.getString(2)).put("watch", it.getInt(3) == 1).apply { if (!it.isNull(4)) put("phoneLanguage", it.getString(4)) }
  }
  @Synchronized fun unsyncedStops(): List<Pair<String, String>> = readableDatabase.rawQuery(
    "SELECT id,ended_at FROM sessions WHERE ended_at IS NOT NULL AND stop_synced=0 AND NOT EXISTS (SELECT 1 FROM chunks WHERE chunks.session_id=sessions.id AND status='pending')", null).use {
    val out = ArrayList<Pair<String, String>>(); while (it.moveToNext()) out += it.getString(0) to it.getString(1); out }
  @Synchronized fun stopSynced(id: String) { writableDatabase.update("sessions", ContentValues().apply { put("stop_synced", 1) }, "id=?", arrayOf(id)) }

  @Synchronized fun localPath(id: String): String? = readableDatabase.rawQuery("SELECT path FROM chunks WHERE id=?", arrayOf(id)).use {
    if (it.moveToFirst() && !it.isNull(0)) it.getString(0) else null }

  /** Recordings belong to the signed-in owner: they must reach the server before the account changes. */
  @Synchronized fun requireUploaded() {
    val waiting = readableDatabase.rawQuery("SELECT COUNT(*) FROM chunks WHERE status IN ('pending','rejected')", null).use { it.moveToFirst(); it.getInt(0) }
    require(waiting == 0) { "$waiting recordings have not reached your Nexus server yet. Connect and let them upload before signing out." }
  }

  @Synchronized fun has(id: String): Boolean = readableDatabase.rawQuery("SELECT 1 FROM chunks WHERE id=?", arrayOf(id)).use { it.moveToFirst() }

  @Synchronized fun nextSequence(sessionId: String, source: String): Int = readableDatabase.rawQuery(
    "SELECT COALESCE(MAX(sequence)+1,0) FROM chunks WHERE session_id=? AND source=?", arrayOf(sessionId, source)).use { it.moveToFirst(); it.getInt(0) }

  @Synchronized fun add(row: JSONObject) {
    writableDatabase.insertOrThrow("chunks", null, ContentValues().apply {
      put("id", row.getString("id")); put("session_id", row.getString("sessionId")); put("source", row.getString("source"))
      put("sequence", row.getInt("sequence")); put("started_at", row.getString("startedAt")); put("started_ms", row.getLong("startedMs"))
      put("duration_ms", row.getInt("durationMs")); put("speech_ratio", row.getDouble("speechRatio")); put("silent", if (row.getBoolean("silent")) 1 else 0)
      put("silenced_ms", row.optInt("silencedMs", 0)); put("path", row.optString("path").ifEmpty { null }); put("sha256", row.optString("sha256").ifEmpty { null })
      put("size", row.optLong("size", 0)); put("phone_text", row.optString("phoneText").ifEmpty { null }?.let { store.seal(it) })
      put("phone_language", row.optString("phoneLanguage").ifEmpty { null }); put("created", System.currentTimeMillis())
      put("next_attempt", row.optLong("notBefore", 0))
    })
  }

  /** Adds late on-device draft text to a chunk that is still waiting for upload. */
  @Synchronized fun appendPhoneText(id: String, text: String): Boolean {
    val existing = readableDatabase.rawQuery("SELECT phone_text FROM chunks WHERE id=? AND status='pending'", arrayOf(id)).use {
      if (!it.moveToFirst()) return false
      if (it.isNull(0)) "" else runCatching { store.open(it.getString(0)) }.getOrDefault("")
    }
    if (existing.endsWith(text)) return true
    val joined = (if (existing.isEmpty()) text else "$existing $text").take(60000)
    return writableDatabase.update("chunks", ContentValues().apply { put("phone_text", store.seal(joined)) }, "id=? AND status='pending'", arrayOf(id)) == 1
  }

  /** The next chunk due for upload, oldest first. */
  @Synchronized fun next(now: Long): JSONObject? = readableDatabase.rawQuery(
    "SELECT id,session_id,source,sequence,started_at,duration_ms,speech_ratio,silent,silenced_ms,path,sha256,phone_text,phone_language,attempts FROM chunks WHERE status='pending' AND next_attempt<=? ORDER BY started_ms LIMIT 1",
    arrayOf(now.toString())).use { if (!it.moveToFirst()) null else JSONObject().apply {
      put("id", it.getString(0)); put("sessionId", it.getString(1)); put("source", it.getString(2)); put("sequence", it.getInt(3))
      put("startedAt", it.getString(4)); put("durationMs", it.getInt(5)); put("speechRatio", it.getDouble(6)); put("silent", it.getInt(7) == 1)
      put("silencedMs", it.getInt(8)); if (!it.isNull(9)) put("path", it.getString(9)); if (!it.isNull(10)) put("sha256", it.getString(10))
      if (!it.isNull(11)) put("phoneText", runCatching { store.open(it.getString(11)) }.getOrNull()); if (!it.isNull(12)) put("phoneLanguage", it.getString(12))
      put("attempts", it.getInt(13))
    } }

  /** When the earliest waiting chunk becomes due, or null when nothing waits. */
  @Synchronized fun nextDue(): Long? = readableDatabase.rawQuery("SELECT MIN(next_attempt) FROM chunks WHERE status='pending'", null).use {
    if (it.moveToFirst() && !it.isNull(0)) it.getLong(0) else null }

  @Synchronized fun uploaded(id: String, stored: String) {
    writableDatabase.update("chunks", ContentValues().apply { put("status", "uploaded"); put("stored", stored); put("uploaded_at", System.currentTimeMillis()); putNull("error") }, "id=?", arrayOf(id))
  }
  @Synchronized fun retry(id: String, attempts: Int, error: String) {
    val delay = minOf(3_600_000L, 15_000L * (1L shl minOf(attempts, 8)))
    writableDatabase.update("chunks", ContentValues().apply { put("attempts", attempts); put("next_attempt", System.currentTimeMillis() + delay); put("error", error.take(300)) }, "id=?", arrayOf(id))
  }
  @Synchronized fun reject(id: String, error: String) {
    writableDatabase.update("chunks", ContentValues().apply { put("status", "rejected"); put("error", error.take(300)) }, "id=?", arrayOf(id))
  }
  /** Rejected chunks are kept with their audio and can be retried after a server update. */
  @Synchronized fun retryRejected(): Int = writableDatabase.update("chunks", ContentValues().apply { put("status", "pending"); put("next_attempt", 0); put("attempts", 0) }, "status='rejected'", null)

  /** Deletes archived audio after [keepDays] (0 = as soon as the server stored it) and caps local use. */
  @Synchronized fun cleanup(keepDays: Int, maxBytes: Long = 4L * 1024 * 1024 * 1024): Int {
    var removed = 0
    val cutoff = System.currentTimeMillis() - keepDays * 86_400_000L
    fun drop(c: Cursor) { while (c.moveToNext()) { if (!c.isNull(1)) File(c.getString(1)).delete(); writableDatabase.update("chunks", ContentValues().apply { putNull("path") }, "id=?", arrayOf(c.getString(0))); removed++ } }
    readableDatabase.rawQuery("SELECT id,path FROM chunks WHERE status='uploaded' AND stored IN ('directory','database') AND path IS NOT NULL AND uploaded_at<=?", arrayOf(cutoff.toString())).use { drop(it) }
    var used = readableDatabase.rawQuery("SELECT COALESCE(SUM(size),0) FROM chunks WHERE path IS NOT NULL", null).use { it.moveToFirst(); it.getLong(0) }
    if (used > maxBytes) readableDatabase.rawQuery("SELECT id,path,size FROM chunks WHERE status='uploaded' AND path IS NOT NULL ORDER BY started_ms", null).use {
      while (used > maxBytes && it.moveToNext()) { File(it.getString(1)).delete(); used -= it.getLong(2)
        writableDatabase.update("chunks", ContentValues().apply { putNull("path") }, "id=?", arrayOf(it.getString(0))); removed++ }
    }
    // Metadata older than 30 days is no longer needed on the phone.
    writableDatabase.delete("chunks", "status='uploaded' AND path IS NULL AND started_ms<?", arrayOf((System.currentTimeMillis() - 30 * 86_400_000L).toString()))
    return removed
  }

  @Synchronized fun summary(sinceMs: Long): JSONObject {
    val result = JSONObject()
    readableDatabase.rawQuery("SELECT status,COUNT(*),COALESCE(SUM(size),0) FROM chunks GROUP BY status", null).use {
      while (it.moveToNext()) result.put(it.getString(0), JSONObject().put("count", it.getInt(1)).put("bytes", it.getLong(2))) }
    readableDatabase.rawQuery("SELECT COALESCE(SUM(CASE WHEN source='phone' THEN duration_ms END),0), COALESCE(SUM(CASE WHEN source='phone' THEN duration_ms*speech_ratio END),0), COALESCE(SUM(CASE WHEN source='watch' THEN duration_ms END),0), COUNT(CASE WHEN source='watch' THEN 1 END) FROM chunks WHERE started_ms>=?", arrayOf(sinceMs.toString())).use {
      it.moveToFirst(); result.put("todayMs", it.getLong(0)).put("todaySpeechMs", it.getLong(1)).put("todayWatchMs", it.getLong(2)).put("todayWatchChunks", it.getInt(3)) }
    readableDatabase.rawQuery("SELECT error FROM chunks WHERE error IS NOT NULL AND status!='uploaded' ORDER BY created DESC LIMIT 1", null).use {
      if (it.moveToFirst() && !it.isNull(0)) result.put("lastError", it.getString(0)) }
    readableDatabase.rawQuery("SELECT MAX(uploaded_at) FROM chunks", null).use { if (it.moveToFirst() && !it.isNull(0)) result.put("lastUploadAt", it.getLong(0)) }
    readableDatabase.rawQuery("SELECT COALESCE(SUM(size),0) FROM chunks WHERE path IS NOT NULL", null).use { it.moveToFirst(); result.put("localBytes", it.getLong(0)) }
    return result
  }

  @Synchronized fun recent(limit: Int): JSONArray {
    val out = JSONArray()
    readableDatabase.rawQuery("SELECT id,source,started_at,duration_ms,speech_ratio,silent,status,stored,phone_text,error FROM chunks ORDER BY started_ms DESC LIMIT ?", arrayOf(limit.coerceIn(1, 200).toString())).use {
      while (it.moveToNext()) out.put(JSONObject().put("id", it.getString(0)).put("source", it.getString(1)).put("startedAt", it.getString(2))
        .put("durationMs", it.getInt(3)).put("speechRatio", it.getDouble(4)).put("silent", it.getInt(5) == 1).put("status", it.getString(6))
        .put("stored", if (it.isNull(7)) JSONObject.NULL else it.getString(7))
        .put("phoneText", if (it.isNull(8)) JSONObject.NULL else runCatching { store.open(it.getString(8)) }.getOrDefault(""))
        .put("error", if (it.isNull(9)) JSONObject.NULL else it.getString(9)))
    }
    return out
  }
}
