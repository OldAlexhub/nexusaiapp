package com.nexus_life_ai

import android.content.Context
import com.nexus_life_ai.audio.QuietHours
import org.json.JSONObject

object RecorderQuietHours {
  fun load(context: Context): QuietHours? = runCatching {
    NexusStore(context).use { store ->
      val preferences = JSONObject(store.cacheGet("/settings") ?: "{}").optJSONObject("preferences")
      QuietHours.parse(preferences?.optString("quietStart"), preferences?.optString("quietEnd"), preferences?.optString("timezone"))
    }
  }.getOrNull()

  fun status(context: Context): JSONObject {
    val hours = load(context)
    return JSONObject().put("configured", hours != null).put("active", hours?.active() ?: false)
      .put("start", hours?.start ?: JSONObject.NULL).put("end", hours?.end ?: JSONObject.NULL)
      .put("timezone", hours?.timezone ?: JSONObject.NULL)
  }

  fun settingsChanged(context: Context) {
    NexusWidget.refresh(context)
    NexusRecorderService.instance?.refreshQuietHours()
    runCatching { WatchBridge.publish(context) }
  }
}
