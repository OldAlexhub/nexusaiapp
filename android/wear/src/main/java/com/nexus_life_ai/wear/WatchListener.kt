package com.nexus_life_ai.wear

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.WearableListenerService
import java.io.File

/** Phone recorder state in, clip receipts (the phone deleting a clip's data item) back. */
class WatchListener : WearableListenerService() {
  override fun onDataChanged(events: DataEventBuffer) {
    for (event in events) {
      val path = event.dataItem.uri.path ?: continue
      when {
        path == "/nexus/phone/intelligence" && event.type == DataEvent.TYPE_CHANGED -> {
          val value=DataMapItem.fromDataItem(event.dataItem).dataMap.getString("value")?:continue
          if(value.length<60000)WatchVault.put(this,"intelligence",value)
        }
        path == WatchRecorderService.PHONE_STATE && event.type == DataEvent.TYPE_CHANGED -> {
          val state = DataMapItem.fromDataItem(event.dataItem).dataMap.getString("state") ?: continue
          WatchRecorderService.prefs(this).edit().putString("phoneState", state).apply()
          val running = WatchRecorderService.instance
          if (running != null) running.wake()
          else if (WatchRecorderService.armed(this) && WatchRecorderService.blocker(this) == null) WatchRecorderService.notifyResume(this)
          WatchRecorderService.publishStatus(this)
        }
        path.startsWith(WatchRecorderService.CLIP) && event.type == DataEvent.TYPE_DELETED -> {
          val id = path.substringAfterLast('/')
          if (id.matches(Regex("[0-9a-f-]{36}"))) {
            File(WatchRecorderService.clips(this), "$id.m4a").delete()
            File(WatchRecorderService.clips(this), "$id.json").delete()
          }
        }
      }
    }
  }
}

/** Android blocks starting the microphone after a reboot; one notification tap restarts listening. */
class WatchBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    // After an update the phone learns the new version straight away.
    runCatching { WatchRecorderService.publishStatus(context) }
    if (WatchRecorderService.armed(context)) WatchRecorderService.notifyResume(context)
  }
}
