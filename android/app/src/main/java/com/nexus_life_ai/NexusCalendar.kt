package com.nexus_life_ai

import android.content.ContentUris
import android.content.Context
import android.provider.CalendarContract
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

/** Explicitly opted-in calendar snapshot. No write access or cloud account credentials. */
object NexusCalendar {
 fun snapshot(context:Context):JSONObject {
  check(NexusAutopilot.calendarAllowed(context)){"Calendar permission is required"}
  val now=System.currentTimeMillis();val from=now-86400000L;val to=now+30*86400000L
  val uri=CalendarContract.Instances.CONTENT_URI.buildUpon().also{ContentUris.appendId(it,from);ContentUris.appendId(it,to)}.build()
  val columns=arrayOf(CalendarContract.Instances.EVENT_ID,CalendarContract.Instances.BEGIN,CalendarContract.Instances.END,CalendarContract.Instances.TITLE,CalendarContract.Instances.EVENT_LOCATION,CalendarContract.Instances.STATUS,CalendarContract.Instances.VISIBLE,CalendarContract.Instances.SELF_ATTENDEE_STATUS)
  val events=JSONArray()
  context.contentResolver.query(uri,columns,null,null,CalendarContract.Instances.BEGIN+" ASC")?.use{cursor->
   while(cursor.moveToNext()){
    if(cursor.getInt(6)==0||cursor.getInt(7)==CalendarContract.Attendees.ATTENDEE_STATUS_DECLINED)continue
    check(events.length()<500){"Calendar has more than 500 upcoming instances. Narrow calendar visibility and retry."}
    val attendees=JSONArray()
    context.contentResolver.query(CalendarContract.Attendees.CONTENT_URI,arrayOf(CalendarContract.Attendees.ATTENDEE_NAME),CalendarContract.Attendees.EVENT_ID+"=?",arrayOf(cursor.getLong(0).toString()),null)?.use{a->while(a.moveToNext()&&attendees.length()<100){a.getString(0)?.takeIf{it.isNotBlank()}?.let{attendees.put(it.take(200))}}}
    events.put(JSONObject().put("externalId","android:${cursor.getLong(0)}:${cursor.getLong(1)}")
     .put("title",(cursor.getString(3)?.takeIf{it.isNotBlank()}?:"Calendar event").take(300))
     .put("startsAt",Instant.ofEpochMilli(cursor.getLong(1)).toString()).put("endsAt",Instant.ofEpochMilli(cursor.getLong(2)).toString())
     .put("location",(cursor.getString(4)?:"").take(500)).put("attendees",attendees)
     .put("cancelled",cursor.getInt(5)==CalendarContract.Events.STATUS_CANCELED))
   }
  }
  return JSONObject().put("events",events).put("window",JSONObject().put("from",Instant.ofEpochMilli(from).toString()).put("to",Instant.ofEpochMilli(to).toString()))
 }
}
