package com.nexus_life_ai

import android.content.Context
import android.content.ContentValues
import android.database.sqlite.SQLiteOpenHelper
import android.database.sqlite.SQLiteDatabase
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONArray
import org.json.JSONObject

/** Only bounded caches and pending changes live here. PostgreSQL remains authoritative. */
class NexusStore(context: Context): SQLiteOpenHelper(context,"nexus-offline.db",null,1) {
  private val appContext=context.applicationContext
  private val prefs=context.getSharedPreferences("nexus-private",Context.MODE_PRIVATE)
  override fun onCreate(db:SQLiteDatabase) {
    db.execSQL("CREATE TABLE cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated INTEGER NOT NULL)")
    db.execSQL("CREATE TABLE pending (id TEXT PRIMARY KEY, value TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', error TEXT, attempts INTEGER NOT NULL DEFAULT 0, next_attempt INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL)")
    db.execSQL("CREATE TABLE alarms (id TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'scheduled')")
    db.execSQL("CREATE TABLE receipts (id TEXT PRIMARY KEY, status TEXT NOT NULL, at INTEGER NOT NULL)")
  }
  override fun onUpgrade(db:SQLiteDatabase,old:Int,new:Int) { throw IllegalStateException("An explicit offline database migration is required") }
  @Synchronized private fun key():SecretKey {
    val store=KeyStore.getInstance("AndroidKeyStore").apply{load(null)}
    (store.getKey("nexus-v1",null) as? SecretKey)?.let{return it}
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore").apply {
      init(KeyGenParameterSpec.Builder("nexus-v1",KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build())
    }.generateKey()
  }
  fun seal(value:String):String {val c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());return Base64.encodeToString(c.iv+c.doFinal(value.toByteArray(Charsets.UTF_8)),Base64.NO_WRAP)}
  fun open(value:String):String {val bytes=Base64.decode(value,Base64.NO_WRAP);val c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,bytes.copyOfRange(0,12)));return String(c.doFinal(bytes.copyOfRange(12,bytes.size)),Charsets.UTF_8)}
  @Synchronized fun secureGet(name:String):String?=prefs.getString(name,null)?.let{open(it)}
  @Synchronized fun secureSet(name:String,value:String?) {val e=prefs.edit();if(value==null)e.remove(name) else e.putString(name,seal(value));check(e.commit()){"Secure storage could not be saved"};if(name=="nexus_session")NexusWidget.refresh(appContext)}
  @Synchronized fun cacheGet(key:String):String?=readableDatabase.rawQuery("SELECT value FROM cache WHERE key=?",arrayOf(key)).use{if(it.moveToFirst())open(it.getString(0)) else null}
  @Synchronized fun cacheUpdated(key:String):Long=readableDatabase.rawQuery("SELECT updated FROM cache WHERE key=?",arrayOf(key)).use{if(it.moveToFirst())it.getLong(0) else 0L}
  @Synchronized fun cacheSet(key:String,value:String) {require(value.length<=4_000_000);val v=ContentValues().apply{put("key",key);put("value",seal(value));put("updated",System.currentTimeMillis())};writableDatabase.insertWithOnConflict("cache",null,v,SQLiteDatabase.CONFLICT_REPLACE)}
  /** Read replicas can be discarded without touching unsent notes, audio or AI receipts. */
  @Synchronized fun clearReadCache() {writableDatabase.delete("cache","(key LIKE '/%' AND key <> '/settings') OR key='notification_plan'",null);NexusWidget.refresh(appContext)}
  @Synchronized fun watchRequests():JSONArray {val items=JSONArray();readableDatabase.rawQuery("SELECT value FROM cache WHERE key LIKE 'watch-request:%' ORDER BY updated",null).use{while(it.moveToNext())items.put(JSONObject(open(it.getString(0))))};return items}
  @Synchronized fun watchAck(id:String){require(id.matches(Regex("[0-9a-f-]{36}")));writableDatabase.delete("cache","key=?",arrayOf("watch-request:$id"))}
  @Synchronized fun enqueue(json:String) {val op=JSONObject(json);val id=op.getString("operationId");require(id.length==36);val v=ContentValues().apply{put("id",id);put("value",seal(json));put("created",System.currentTimeMillis())};writableDatabase.insertOrThrow("pending",null,v)}
  @Synchronized fun pending():JSONArray {val result=JSONArray();readableDatabase.rawQuery("SELECT id,value,status,error,attempts,next_attempt FROM pending ORDER BY created",null).use{while(it.moveToNext())result.put(JSONObject().put("id",it.getString(0)).put("operation",JSONObject(open(it.getString(1)))).put("status",it.getString(2)).put("error",if(it.isNull(3)) JSONObject.NULL else open(it.getString(3))).put("attempts",it.getInt(4)).put("nextAttempt",it.getLong(5)))};return result}
  @Synchronized fun pendingResult(id:String,status:String,error:String?) {if(status=="applied"){writableDatabase.delete("pending","id=?",arrayOf(id));return};val v=ContentValues().apply{put("status",status);put("error",error?.let{seal(it)})};writableDatabase.update("pending",v,"id=?",arrayOf(id))}
  @Synchronized fun pendingRetry(id:String,attempts:Int) {val v=ContentValues().apply{put("attempts",attempts);put("next_attempt",System.currentTimeMillis()+minOf(3600000L,1000L*(1L shl minOf(attempts,12))))};writableDatabase.update("pending",v,"id=?",arrayOf(id))}
  @Synchronized fun resolvePending(id:String,replacement:String) {val json=JSONObject(replacement);require(json.getString("operationId")!=id);writableDatabase.beginTransaction();try{enqueue(replacement);writableDatabase.delete("pending","id=?",arrayOf(id));writableDatabase.setTransactionSuccessful()}finally{writableDatabase.endTransaction()}}
  @Synchronized fun ensureSynced() {require(watchRequests().length()==0 && pending().length()==0 && JSONArray(cacheGet("pendingImports") ?: "[]").length()==0 && JSONArray(cacheGet("companion-outbox") ?: "[]").length()==0 && JSONArray(cacheGet("meeting-inbox") ?: "[]").length()==0 && (cacheGet("pendingPrayer")==null || cacheGet("pendingPrayer")=="null")){"Sync or resolve pending notes, companion requests, meetings and location changes before signing out"}}
  @Synchronized fun clearUserCache() {ensureSynced();require(pending().length()==0){"Sync or resolve pending changes before signing out"};writableDatabase.delete("cache",null,null);writableDatabase.delete("alarms",null,null);writableDatabase.delete("receipts",null,null);secureSet("nexus_session",null)}
}
