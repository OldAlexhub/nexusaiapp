package com.nexus_life_ai

import android.app.*
import android.content.*
import android.os.*
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext

/** Visible, user-started connection to the glasses' phone-side audio stream. */
class NexusCaptureService: Service() {
 private var wake: PowerManager.WakeLock? = null
 private var tasks: HeadlessJsTaskContext? = null
 private var taskId = -1
 companion object {
  @Volatile var active = false
  fun start(context: Context) { ContextCompat.startForegroundService(context, Intent(context, NexusCaptureService::class.java)) }
  fun stop(context: Context) { context.stopService(Intent(context, NexusCaptureService::class.java)) }
 }
 override fun onBind(intent: Intent?) = null
 override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
  if (intent?.action == "STOP") { stopSelf(); return START_NOT_STICKY }
  val manager = getSystemService(NotificationManager::class.java)
  manager.createNotificationChannel(NotificationChannel("nexus-capture", "Day Capture", NotificationManager.IMPORTANCE_LOW))
  val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  val stop = PendingIntent.getService(this, 2, Intent(this, NexusCaptureService::class.java).setAction("STOP"), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  startForeground(27342, NotificationCompat.Builder(this, "nexus-capture").setSmallIcon(android.R.drawable.ic_btn_speak_now)
   .setContentTitle("Nexus on-device transcription").setContentText("Ready for MemoMind audio. Only text is sent to your assistant.")
   .setContentIntent(open).setOngoing(true).setSilent(true).addAction(0, "Stop", stop).build())
  if (!active) {
   active = true
   wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Nexus:DayCapture").apply { acquire(24 * 60 * 60 * 1000L) }
   val context = (application as MainApplication).reactHost.currentReactContext
   if (context == null) { stopSelf(); return START_NOT_STICKY }
   tasks = HeadlessJsTaskContext.getInstance(context)
   taskId = tasks!!.startTask(HeadlessJsTaskConfig("NexusCaptureTask", Arguments.createMap(), 0, true))
  }
  return START_NOT_STICKY
 }
 override fun onTimeout(startId: Int, fgsType: Int) { stopSelf() }
 override fun onDestroy() {
  active = false
  if (wake?.isHeld == true) wake?.release()
  wake = null
  // The JS task observes active=false, closes channels and releases speech resources.
  super.onDestroy()
 }
}
