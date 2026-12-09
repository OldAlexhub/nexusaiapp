package com.nexus_life_ai

import android.Manifest
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.*
import org.json.JSONObject
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.util.concurrent.TimeUnit

object NexusNotifications {
  const val CHANNEL="nexus_gentle"
  fun channel(context:Context) {if(Build.VERSION.SDK_INT>=26){val manager=context.getSystemService(NotificationManager::class.java);manager.createNotificationChannel(NotificationChannel(CHANNEL,"Nexus reminders",NotificationManager.IMPORTANCE_DEFAULT).apply{description="Personal reminders, also shown on your Galaxy Watch";enableVibration(false)})}}
  private fun intent(context:Context,id:String)=PendingIntent.getBroadcast(context,0,Intent(context,NexusAlarmReceiver::class.java).setData(Uri.parse("nexus://reminder/$id")).putExtra("id",id),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  fun schedule(context:Context,id:String,at:Long) {val alarm=context.getSystemService(AlarmManager::class.java);val pi=intent(context,id);val whenAt=maxOf(at,System.currentTimeMillis()+1000);if(Build.VERSION.SDK_INT<31||alarm.canScheduleExactAlarms())alarm.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,whenAt,pi) else alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,whenAt,pi)}
  fun cancel(context:Context,id:String){cancelAlarm(context,id);NotificationManagerCompat.from(context).cancel(id.hashCode())}
  fun cancelAlarm(context:Context,id:String){context.getSystemService(AlarmManager::class.java).cancel(intent(context,id))}
  /** One readable notification; the Galaxy Watch mirrors title and full text. Only restricted records stay hidden. */
  fun post(context:Context,id:String,title:String,body:String,classification:String) {
    if(Build.VERSION.SDK_INT>=33&&ContextCompat.checkSelfPermission(context,Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return
    channel(context)
    val open=PendingIntent.getActivity(context,id.hashCode(),Intent(context,MainActivity::class.java).putExtra("notificationId",id),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val hidden=classification=="restricted"
    val text=if(hidden)"Open Nexus to view this private reminder" else body
    val notification=NotificationCompat.Builder(context,CHANNEL).setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle(if(hidden)"Nexus reminder" else title).setContentText(text).setStyle(NotificationCompat.BigTextStyle().bigText(text)).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setContentIntent(open).setAutoCancel(true).setOnlyAlertOnce(true).build()
    NotificationManagerCompat.from(context).notify(id.hashCode(),notification)
  }
  @Synchronized fun applyPlan(context:Context,store:NexusStore,plan:JSONObject) {
    channel(context);val rows=plan.getJSONArray("items");val ids=mutableSetOf<String>();val db=store.writableDatabase
    val delivered=mutableSetOf<String>();db.rawQuery("SELECT value FROM alarms WHERE status='posted'",null).use{while(it.moveToNext()){val previous=JSONObject(store.open(it.getString(0)));delivered.add(previous.optString("reminder_id")+":"+previous.optString("occurrenceDate"))}}
    for(i in 0 until rows.length()){val r=rows.getJSONObject(i);val id=r.getString("id");if(r.optString("classification")=="religious"&&NexusAutopilot.replacesPreset(store,r.optString("title")))continue;ids.add(id);if(r.has("reminder_id") && delivered.contains(r.getString("reminder_id")+":"+r.optString("occurrenceDate")))continue;val old=db.rawQuery("SELECT status FROM alarms WHERE id=?",arrayOf(id)).use{if(it.moveToFirst())it.getString(0) else null};if(old=="posted")continue
      val at=Instant.parse(r.getString("scheduled_at")).toEpochMilli();val v=ContentValues().apply{put("id",id);put("value",store.seal(r.toString()));put("at",at);put("status","scheduled")};db.insertWithOnConflict("alarms",null,v,android.database.sqlite.SQLiteDatabase.CONFLICT_REPLACE);schedule(context,id,at)
    }
    val existing=mutableListOf<String>();db.rawQuery("SELECT id FROM alarms WHERE status='scheduled'",null).use{while(it.moveToNext())existing.add(it.getString(0))};for(id in existing)if(!ids.contains(id)&&!NexusAutopilot.isLocal(id)){cancel(context,id);db.delete("alarms","id=?",arrayOf(id))}
    store.cacheSet("notification_plan",plan.toString())
  }
  fun restore(context:Context){val store=NexusStore(context);store.readableDatabase.rawQuery("SELECT id,at FROM alarms WHERE status='scheduled'",null).use{while(it.moveToNext())if(it.getLong(1)>System.currentTimeMillis()-3600000)schedule(context,it.getString(0),it.getLong(1))};runCatching{NexusAutopilot.refreshCalendar(context)};enqueueSync(context)}
  fun enqueueSync(context:Context){NexusCompanionWorker.schedule(context);val constraints=Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();WorkManager.getInstance(context).enqueueUniquePeriodicWork("nexus-sync",ExistingPeriodicWorkPolicy.KEEP,PeriodicWorkRequestBuilder<NexusSyncWorker>(15,TimeUnit.MINUTES).setConstraints(constraints).setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS).build())}
  fun cancelAll(context:Context,store:NexusStore){store.readableDatabase.rawQuery("SELECT id FROM alarms",null).use{while(it.moveToNext())cancel(context,it.getString(0))};WorkManager.getInstance(context).cancelUniqueWork("nexus-sync")}
}
class NexusAlarmReceiver:BroadcastReceiver(){override fun onReceive(context:Context,intent:Intent){
 val id=intent.getStringExtra("id")?:return;val store=NexusStore(context);val db=store.writableDatabase;val r=db.rawQuery("SELECT value,status FROM alarms WHERE id=?",arrayOf(id)).use{if(it.moveToFirst()&&it.getString(1)=="scheduled")JSONObject(store.open(it.getString(0)))else null}?:return
 if(Build.VERSION.SDK_INT>=33&&ContextCompat.checkSelfPermission(context,Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return
 NexusNotifications.post(context,id,r.getString("title"),r.optString("body"),r.optString("classification"))
 db.update("alarms",ContentValues().apply{put("status","posted")},"id=?",arrayOf(id))
 if(!NexusAutopilot.isLocal(id))db.insertWithOnConflict("receipts",null,ContentValues().apply{put("id",id);put("status","posted");put("at",System.currentTimeMillis())},android.database.sqlite.SQLiteDatabase.CONFLICT_REPLACE)
}}
class NexusBootReceiver:BroadcastReceiver(){override fun onReceive(context:Context,intent:Intent){NexusNotifications.restore(context);if(intent.action==Intent.ACTION_BOOT_COMPLETED||intent.action==Intent.ACTION_MY_PACKAGE_REPLACED){runCatching{NexusRecorderService.ensure(context,false)};runCatching{AudioUploadWorker.schedule(context)}}}}
class NexusSyncWorker(context:Context,params:WorkerParameters):Worker(context,params){
 override fun doWork():Result {
  runCatching{NexusAutopilot.refreshCalendar(applicationContext)}
  val store=NexusStore(applicationContext);var session=store.secureGet("nexus_session")?.let{JSONObject(it)}?:return Result.success()
  fun request(path:String,body:JSONObject?=null,renewed:Boolean=false):JSONObject {
   val url=URL(session.getString("baseUrl")+"/api"+path);require(url.protocol=="https"||(BuildConfig.DEBUG&&url.protocol=="http"))
   val conn=url.openConnection() as HttpURLConnection;conn.connectTimeout=15000;conn.readTimeout=20000;conn.instanceFollowRedirects=false;conn.setRequestProperty("Authorization","Bearer "+session.getString("token"));conn.setRequestProperty("Content-Type","application/json");conn.setRequestProperty("X-Nexus-Client","android")
   try{if(body!=null){conn.requestMethod="POST";conn.doOutput=true;conn.outputStream.use{it.write(body.toString().toByteArray())}};if(conn.responseCode==401){if(renewed)throw SecurityException("Personal phone pairing needs renewal");session=JSONObject(PersonalDevice(applicationContext,store).connect());return request(path,body,true)};if(path.startsWith("/notifications/")&&body!=null&&conn.responseCode in listOf(404,409))return JSONObject();if(conn.responseCode !in 200..299)throw IllegalStateException("Nexus unavailable");return JSONObject(conn.inputStream.bufferedReader().use{it.readText()})}finally{conn.disconnect()}
  }
  try{
   // Refresh the recording schedule even when the app's UI and JS runtime are closed.
   store.cacheSet("/settings",request("/settings").toString());RecorderQuietHours.settingsChanged(applicationContext)
   val pending=store.pending();val batch=JSONArray();for(i in 0 until pending.length()){val op=pending.getJSONObject(i);if(op.getString("status")=="pending"&&op.getLong("nextAttempt")<=System.currentTimeMillis()&&batch.length()<100)batch.put(op.getJSONObject("operation"))}
   if(batch.length()>0){val results=request("/sync",JSONObject().put("operations",batch)).getJSONArray("results");for(i in 0 until results.length()){val r=results.getJSONObject(i);store.pendingResult(r.getString("operationId"),r.getString("status"),r.toString())}}
   if(store.cacheGet("pendingPrayer")==null || store.cacheGet("pendingPrayer")=="null") NexusNotifications.applyPlan(applicationContext,store,request("/notifications/plan"))
   val receipts=mutableListOf<Pair<String,String>>();store.readableDatabase.rawQuery("SELECT id,status FROM receipts",null).use{while(it.moveToNext())receipts.add(Pair(it.getString(0),it.getString(1)))}
   for((id,status) in receipts){request("/notifications/$id/status",JSONObject().put("status",status));store.writableDatabase.delete("receipts","id=?",arrayOf(id))}
   return Result.success()
  }catch(e:SecurityException){store.cacheSet("sync_status",JSONObject().put("error","Sign in again to reconnect to Nexus").toString());return Result.failure()}
  catch(e:Exception){return Result.retry()}
 }
}
