package com.nexus_life_ai

import android.app.*
import android.content.*
import android.os.*
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/** Persistent visible receiver for the paired glasses; Pause always wins. */
class NexusCaptureService: HeadlessJsTaskService() {
 companion object {
  @Volatile var active = false
  fun start(context: Context) {
   val store = NexusStore(context)
   if (store.secureGet("nexus_session") == null || store.secureGet("capture_automatic") == "false") return
   store.secureSet("capture_armed", "true")
   ContextCompat.startForegroundService(context, Intent(context, NexusCaptureService::class.java))
  }
  fun restore(context: Context) {
   if (NexusStore(context).secureGet("capture_armed") == "true") runCatching { start(context) }
  }
  fun stop(context: Context) { context.stopService(Intent(context, NexusCaptureService::class.java)) }
 }
 override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
  val store = NexusStore(this)
  if (intent?.action == "STOP") { store.secureSet("capture_automatic", "false"); stopSelf(); return START_NOT_STICKY }
  if (store.secureGet("nexus_session") == null || store.secureGet("capture_automatic") == "false") { stopSelf(); return START_NOT_STICKY }
  val manager = getSystemService(NotificationManager::class.java)
  manager.createNotificationChannel(NotificationChannel("nexus-capture", "Day Capture", NotificationManager.IMPORTANCE_LOW))
  val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  val stop = PendingIntent.getService(this, 2, Intent(this, NexusCaptureService::class.java).setAction("STOP"), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  startForeground(27342, NotificationCompat.Builder(this, "nexus-capture").setSmallIcon(android.R.drawable.ic_btn_speak_now)
   .setContentTitle("Nexus is on standby").setContentText("Ready for your glasses · speech stays on this phone.")
   .setContentIntent(open).setOngoing(true).setSilent(true).addAction(0, "Pause", stop).build())
  if (!active) {
   active = true
   startTask(HeadlessJsTaskConfig("NexusCaptureTask", Arguments.createMap(), 0, true))
  }
  return START_STICKY
 }
 override fun onTimeout(startId: Int, fgsType: Int) { stopSelf() }
 override fun onDestroy() {
  active = false
  // The JS task observes active=false, closes channels and releases speech resources.
  super.onDestroy()
 }
}
