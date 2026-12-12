package com.nexus_life_ai.wear

import android.app.PendingIntent
import android.content.Intent
import androidx.wear.watchface.complications.data.*
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingComplicationDataSourceService

/** A stable private shortcut, never a stale claim that a microphone is active. */
class NexusComplication:SuspendingComplicationDataSourceService(){
 override suspend fun onComplicationRequest(request:ComplicationRequest):ComplicationData?=data(request.complicationType)
 override fun getPreviewData(type:ComplicationType):ComplicationData?=data(type)
 private fun data(type:ComplicationType):ComplicationData?{
  if(type!=ComplicationType.SHORT_TEXT)return null
  val label=WatchLanguage.text(this,"Ask","اسأل")
  val action=PendingIntent.getActivity(this,31,Intent(this,WatchMainActivity::class.java).putExtra("nexusPage","ask"),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  return ShortTextComplicationData.Builder(PlainComplicationText.Builder(label).build(),PlainComplicationText.Builder(WatchLanguage.text(this,"Open Ask Nexus","فتح اسأل نيكسس")).build())
   .setTitle(PlainComplicationText.Builder("Nexus").build()).setTapAction(action).build()
 }
}
