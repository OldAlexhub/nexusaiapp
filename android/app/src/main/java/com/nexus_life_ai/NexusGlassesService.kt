package com.nexus_life_ai

import android.app.*
import android.content.*
import android.os.*
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.work.*
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicBoolean

/** Automatically armed from the visible, linked Nexus app; bounded by Android's service limits. */
class NexusGlassesService:Service() {
 private val alive=AtomicBoolean(false)
 private var connection:HttpURLConnection?=null
 private val handler=Handler(Looper.getMainLooper())
 private var lastCheck=0L
 companion object {
  @Volatile var until=0L
  private const val ID=27341
  fun start(context:Context){ContextCompat.startForegroundService(context,Intent(context,NexusGlassesService::class.java))}
  fun stop(context:Context){context.stopService(Intent(context,NexusGlassesService::class.java))}
 }
 override fun onBind(intent:Intent?)=null
 override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int {
  if(intent?.action=="STOP"){NexusStore(this).secureSet("glasses_automatic","false");stopSelf();return START_NOT_STICKY}
  val manager=getSystemService(NotificationManager::class.java)
  manager.createNotificationChannel(NotificationChannel("nexus-glasses","Glasses companion",NotificationManager.IMPORTANCE_LOW))
  val open=PendingIntent.getActivity(this,0,Intent(this,MainActivity::class.java),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  val stop=PendingIntent.getService(this,1,Intent(this,NexusGlassesService::class.java).setAction("STOP"),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  startForeground(ID,NotificationCompat.Builder(this,"nexus-glasses").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("Nexus glasses companion").setContentText("On-device speech recognition is available to MemoMind. Ends after two hours.").setContentIntent(open).setOngoing(true).setSilent(true).addAction(0,"Stop",stop).build())
  if(alive.compareAndSet(false,true)) {
   until=System.currentTimeMillis()+2*60*60*1000L
   handler.postDelayed({stopSelf()},2*60*60*1000L)
   Thread({listen()},"NexusGlassesEvents").start()
  }
  return START_NOT_STICKY
 }
 private fun open(session:JSONObject,path:String):HttpURLConnection {
  val conn=URL(session.getString("baseUrl")+"/api"+path).openConnection() as HttpURLConnection
  conn.setRequestProperty("Authorization","Bearer "+session.getString("token"));conn.setRequestProperty("X-Nexus-Client","android")
  conn.connectTimeout=15000;conn.readTimeout=45000;conn.instanceFollowRedirects=false
  return conn
 }
 private fun checkWork(store:NexusStore) {
  if(System.currentTimeMillis()-lastCheck<10000)return
  lastCheck=System.currentTimeMillis()
  val session=store.secureGet("nexus_session")?.let{JSONObject(it)}?:return
  val c=open(session,"/ai-requests?pending=true")
  try { if(c.responseCode!=200)return
   val items=JSONObject(c.inputStream.bufferedReader().use{it.readText()}).getJSONArray("items")
   val pending=(0 until items.length()).any{val j=items.getJSONObject(it);j.optString("status")=="pending_phone"||(j.optString("status")=="processing_phone"&&runCatching{java.time.Instant.parse(j.optString("lease_until")).toEpochMilli()<System.currentTimeMillis()}.getOrDefault(false))}
   if(pending)WorkManager.getInstance(this).enqueueUniqueWork("nexus-glasses-request",ExistingWorkPolicy.KEEP,OneTimeWorkRequestBuilder<NexusCompanionWorker>().setInputData(workDataOf("interactiveGlasses" to true)).setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build())
  }finally{c.disconnect()}
 }
 private fun listen(){val store=NexusStore(this);var backoff=2000L
  while(alive.get()&&System.currentTimeMillis()<until){
   try{
    val raw=store.secureGet("nexus_session")?:break
    connection=open(JSONObject(raw),"/events");connection!!.setRequestProperty("Accept","text/event-stream")
    if(connection!!.responseCode==401){PersonalDevice(this,store).connect(null);throw IllegalStateException("Session renewed")}
    check(connection!!.responseCode==200)
    backoff=2000L
    connection!!.inputStream.bufferedReader().use{reader->
     while(alive.get()){val line=reader.readLine()?:break;if(line.startsWith("event:")||line.startsWith(": heartbeat"))checkWork(store)}
    }
   }catch(_:Exception){}finally{connection?.disconnect();connection=null}
   if(alive.get())try{Thread.sleep(backoff)}catch(_:InterruptedException){};backoff=(backoff*2).coerceAtMost(60000L)
  }
  handler.post{stopSelf()}
 }
 override fun onTimeout(startId:Int,fgsType:Int){stopSelf()}
 override fun onDestroy(){alive.set(false);until=0;connection?.disconnect();handler.removeCallbacksAndMessages(null);super.onDestroy()}
}
