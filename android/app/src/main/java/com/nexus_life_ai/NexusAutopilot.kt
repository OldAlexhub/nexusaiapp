package com.nexus_life_ai

import android.Manifest
import android.content.*
import android.content.pm.PackageManager
import android.database.sqlite.SQLiteDatabase
import android.os.Build
import android.os.PowerManager
import android.provider.CalendarContract
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.*

/**
 * Zero-touch delivery. Items are posted as ordinary Android notifications, which the paired Galaxy
 * Watch mirrors on its own. Worship items are computed in JS from bundled, sourced text; calendar
 * items are read here from the device calendar.
 * Local items use the "local:" id namespace and never produce server receipts.
 */
object NexusAutopilot {
 const val PREFIX="local:"
 private const val DAY=86400000L
 /** Server worship presets that Autopilot replaces with full sourced text, so the watch never shows both. */
 val PRESET_TITLES=setOf("Morning remembrance","Evening remembrance","Friday reading and preparation")
 fun isLocal(id:String)=id.startsWith(PREFIX)
 fun config(store:NexusStore):JSONObject=store.cacheGet("autopilot")?.let{runCatching{JSONObject(it)}.getOrNull()}?:JSONObject()
 private fun on(c:JSONObject,key:String)=c.optBoolean("enabled",true)&&c.optBoolean(key,true)
 fun replacesPreset(store:NexusStore,title:String):Boolean = false


 /** Replace one local group (worship or calendar) atomically: new/changed items are (re)armed, removed ones cancelled. */
 @Synchronized fun applyLocal(context:Context,store:NexusStore,group:String,items:JSONArray) {
  require(group.matches(Regex("[a-z]+")))
  NexusNotifications.channel(context)
  val prefix="$PREFIX$group:";val db=store.writableDatabase;val now=System.currentTimeMillis();val keep=mutableSetOf<String>()
  for(i in 0 until items.length()) {
   val item=items.getJSONObject(i);val id=prefix+item.getString("key");val at=item.getLong("at")
   if(at<now-60000)continue
   keep.add(id)
   val status=db.rawQuery("SELECT status FROM alarms WHERE id=?",arrayOf(id)).use{if(it.moveToFirst())it.getString(0)else null}
   if(status=="posted")continue
   val row=JSONObject().put("id",id).put("title",item.getString("title")).put("body",item.optString("body")).put("classification",item.optString("classification","personal")).put("local",true)
   db.insertWithOnConflict("alarms",null,ContentValues().apply{put("id",id);put("value",store.seal(row.toString()));put("at",at);put("status","scheduled")},SQLiteDatabase.CONFLICT_REPLACE)
   NexusNotifications.schedule(context,id,at)
  }
  val cancel=mutableListOf<String>();val purge=mutableListOf<String>()
  db.rawQuery("SELECT id,status,at FROM alarms WHERE id LIKE ?",arrayOf("$prefix%")).use{while(it.moveToNext()){
   val id=it.getString(0)
   if(it.getString(1)=="scheduled"&&id !in keep)cancel.add(id) else if(it.getString(1)=="posted"&&it.getLong(2)<now-2*DAY)purge.add(id)
  }}
  for(id in cancel)NexusNotifications.cancelAlarm(context,id)
  for(id in cancel+purge)db.delete("alarms","id=?",arrayOf(id))
 }

 /** Upcoming device-calendar events (all synced accounts) become phone/watch alerts plus an optional morning agenda. */
 fun refreshCalendar(context:Context) {
  val store=NexusStore(context)
  applyLocal(context,store,"worship",JSONArray())
  val preferences=store.cacheGet("/settings")?.let{runCatching{JSONObject(it).optJSONObject("preferences")}.getOrNull()}
  val c=JSONObject().put("enabled",preferences?.optBoolean("calendarSync",false)==true).put("calendar",true).put("agenda",true)

  if(!on(c,"calendar")||!calendarAllowed(context)){applyLocal(context,store,"calendar",JSONArray());return}
  val lead=c.optInt("calendarLeadMinutes",10).coerceIn(0,120)
  val now=System.currentTimeMillis();val zone=TimeZone.getDefault()
  val time=android.text.format.DateFormat.getTimeFormat(context).apply{timeZone=zone}
  val dayKey=SimpleDateFormat("yyyy-MM-dd",Locale.US).apply{timeZone=zone}
  val utcDay=SimpleDateFormat("yyyy-MM-dd",Locale.US).apply{timeZone=TimeZone.getTimeZone("UTC")}
  val uri=CalendarContract.Instances.CONTENT_URI.buildUpon().also{ContentUris.appendId(it,now-DAY);ContentUris.appendId(it,now+2*DAY)}.build()
  val columns=arrayOf(CalendarContract.Instances.EVENT_ID,CalendarContract.Instances.BEGIN,CalendarContract.Instances.END,CalendarContract.Instances.TITLE,CalendarContract.Instances.EVENT_LOCATION,CalendarContract.Instances.ALL_DAY,CalendarContract.Instances.SELF_ATTENDEE_STATUS,CalendarContract.Instances.STATUS,CalendarContract.Instances.VISIBLE)
  data class Event(val id:Long,val begin:Long,val end:Long,val title:String,val location:String,val allDay:Boolean)
  val events=mutableListOf<Event>()
  context.contentResolver.query(uri,columns,null,null,CalendarContract.Instances.BEGIN+" ASC")?.use{while(it.moveToNext()){
   if(it.getInt(8)==0||it.getInt(7)==CalendarContract.Events.STATUS_CANCELED||it.getInt(6)==CalendarContract.Attendees.ATTENDEE_STATUS_DECLINED)continue
   events.add(Event(it.getLong(0),it.getLong(1),it.getLong(2),it.getString(3)?.trim().takeUnless{t->t.isNullOrEmpty()}?:"Calendar event",it.getString(4)?.trim()?:"",it.getInt(5)==1))
  }}
  val items=JSONArray()
  for(e in events){
   if(e.allDay||e.begin<=now)continue
   val body=listOf(time.format(Date(e.begin))+"–"+time.format(Date(e.end)),e.location).filter{it.isNotBlank()}.joinToString(" · ")
   items.put(JSONObject().put("key","event:${e.id}:${e.begin}").put("at",maxOf(e.begin-lead*60000L,now+5000)).put("title",(if(lead==0)"Now · " else "In $lead min · ")+e.title).put("body",body))
  }
  if(on(c,"agenda")){
   val (hour,minute)=(c.optString("agendaTime","07:30").split(":").mapNotNull{it.toIntOrNull()}+listOf(7,30)).let{Pair(it[0].coerceIn(0,23),it[1].coerceIn(0,59))}
   for(offset in 0..1){
    val at=Calendar.getInstance(zone).apply{add(Calendar.DAY_OF_YEAR,offset);set(Calendar.HOUR_OF_DAY,hour);set(Calendar.MINUTE,minute);set(Calendar.SECOND,0);set(Calendar.MILLISECOND,0)}
    if(at.timeInMillis<=now)continue
    val key=dayKey.format(at.time)
    // All-day instances are stored as UTC dates spanning [begin, end); timed ones compare by local date.
    val day=events.filter{e->if(e.allDay)generateSequence(e.begin){it+DAY}.takeWhile{it<e.end}.any{utcDay.format(Date(it))==key} else dayKey.format(Date(e.begin))==key}
    if(day.isEmpty())continue
    val lines=day.take(8).map{if(it.allDay)"All day · "+it.title else time.format(Date(it.begin))+" · "+it.title}+(if(day.size>8)listOf("+${day.size-8} more") else emptyList())
    items.put(JSONObject().put("key","agenda:"+key).put("at",at.timeInMillis).put("title","Today · ${day.size} event"+(if(day.size==1)"" else "s")).put("body",lines.joinToString("\n")))
   }
  }
  applyLocal(context,store,"calendar",items)
 }
 fun calendarAllowed(context:Context)=ContextCompat.checkSelfPermission(context,Manifest.permission.READ_CALENDAR)==PackageManager.PERMISSION_GRANTED

 fun status(context:Context,store:NexusStore):JSONObject {
  val watch=WatchBridge.watchStatus(context)
  val next=store.readableDatabase.rawQuery("SELECT value,at FROM alarms WHERE status='scheduled' AND at>? ORDER BY at LIMIT 1",arrayOf(System.currentTimeMillis().toString())).use{if(it.moveToFirst())JSONObject().put("title",JSONObject(store.open(it.getString(0))).optString("title")).put("at",it.getLong(1)) else null}
  val count=store.readableDatabase.rawQuery("SELECT COUNT(*) FROM alarms WHERE status='scheduled' AND at>?",arrayOf(System.currentTimeMillis().toString())).use{if(it.moveToFirst())it.getInt(0)else 0}
  return JSONObject()
   .put("notifications",NotificationManagerCompat.from(context).areNotificationsEnabled())
   .put("exactAlarms",Build.VERSION.SDK_INT<31||context.getSystemService(android.app.AlarmManager::class.java).canScheduleExactAlarms())
   .put("calendar",calendarAllowed(context))
   .put("battery",context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName))
   .put("recorder",NexusRecorderService.instance!=null)
   .put("microphone",NexusRecorderService.permitted(context))
   .put("watchSeenAt",watch?.optLong("receivedAt")?:JSONObject.NULL)
   .put("scheduled",count)
   .put("next",next?:JSONObject.NULL)
 }
}
