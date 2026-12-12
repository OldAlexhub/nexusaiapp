package com.nexus_life_ai

import android.Manifest
import android.app.AlarmManager
import android.app.Activity
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import java.util.Calendar
import java.net.URL
import java.net.HttpURLConnection
import java.io.File
import androidx.core.content.FileProvider
import android.content.Intent
import android.content.Context
import android.content.pm.PackageManager
import android.location.LocationManager
import android.location.LocationListener
import android.location.Location
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.speech.tts.TextToSpeech
import androidx.core.content.ContextCompat
import androidx.core.app.NotificationManagerCompat
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager
import org.json.JSONObject
import org.json.JSONArray
import java.util.UUID
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class NexusPackage:ReactPackage {
 override fun createNativeModules(context:ReactApplicationContext):List<NativeModule> = listOf(NexusModule(context))
 override fun createViewManagers(context:ReactApplicationContext):List<ViewManager<*,*>> = emptyList()
}
class NexusModule(private val ctx:ReactApplicationContext):ReactContextBaseJavaModule(ctx),ActivityEventListener {
 private val executor=Executors.newCachedThreadPool();private val store=NexusStore(ctx);private val chat=ChatGptSession(ctx,store)
 private var picker:Promise?=null;private var tts:TextToSpeech?=null;private var lastIntent:Int=0
 init{ctx.addActivityEventListener(this);NexusNotifications.channel(ctx);NexusNotifications.enqueueSync(ctx);NexusRecorderService.listener={emit("NexusRecorderLive",it)}}
 override fun getName()="NexusNative"
 private fun run(p:Promise,fn:()->Any?){executor.execute{try{p.resolve(fn())}catch(e:Exception){p.reject("NEXUS_ERROR",e.message?:"Operation could not be completed")}}}
 private fun emit(name:String,value:String){if(ctx.hasActiveReactInstance())runCatching{ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(name,value)}}
 @ReactMethod fun addListener(name:String){}
 @ReactMethod fun removeListeners(count:Int){}
 @ReactMethod fun uuid(p:Promise){p.resolve(UUID.randomUUID().toString())}
 @ReactMethod fun widgetInfo(p:Promise)=run(p){JSONObject().put("installed",NexusWidget.ids(ctx).isNotEmpty()).put("agendaTitles",store.cacheGet("widget:agenda-titles")=="true").toString()}
 @ReactMethod fun widgetPin(p:Promise){Handler(Looper.getMainLooper()).post{try{p.resolve(NexusWidget.pin(ctx))}catch(e:Exception){p.reject("WIDGET",e.message)}}}
 @ReactMethod fun widgetAgendaTitles(enabled:Boolean,p:Promise)=run(p){store.cacheSet("widget:agenda-titles",enabled.toString());NexusWidget.refresh(ctx);true}
 // ---- Recorder (phone microphone + Galaxy Watch) ----
 @ReactMethod fun recorderStart(p:Promise){try{check(ctx.currentActivity!=null){"Open Nexus to start recording"};NexusRecorderService.start(ctx);p.resolve(true)}catch(e:Exception){p.reject("RECORDER",e.message)}}
 @ReactMethod fun recorderStop(p:Promise)=run(p){NexusRecorderService.stop(ctx);true}
 @ReactMethod fun recorderPause(minutes:Double,p:Promise)=run(p){NexusRecorderService.pause(ctx,minutes.toInt());true}
 @ReactMethod fun recorderResume(p:Promise)=run(p){NexusRecorderService.resume(ctx);true}
 @ReactMethod fun recorderEnsure(p:Promise)=run(p){NexusRecorderService.ensure(ctx,ctx.currentActivity!=null);runCatching{WatchBridge.publish(ctx)};true}
 @ReactMethod fun recorderStatus(p:Promise)=run(p){NexusRecorderService.status(ctx).toString()}
 @ReactMethod fun calendarSnapshot(p:Promise)=run(p){NexusCalendar.snapshot(ctx).toString()}
 @ReactMethod fun watchPublish(value:String,p:Promise)=run(p){require(value.length<60000);WatchBridge.publishIntelligence(ctx,JSONObject(value));true}
 @ReactMethod fun watchRequests(p:Promise)=run(p){store.watchRequests().toString()}
 @ReactMethod fun watchAck(id:String,p:Promise)=run(p){store.watchAck(id);true}
 @ReactMethod fun recorderConfigure(patch:String,p:Promise)=run(p){NexusRecorderService.configure(ctx,JSONObject(patch)).toString()}
 @ReactMethod fun recorderRecent(limit:Double,p:Promise)=run(p){NexusAudioQueue.get(ctx).recent(limit.toInt()).toString()}
 @ReactMethod fun recorderUploadNow(p:Promise)=run(p){NexusAudioQueue.get(ctx).retryRejected();AudioUploadWorker.schedule(ctx);true}
 // Galaxy Watch app carried inside this APK, installed over the watch's Wireless debugging (WatchInstaller).
 @ReactMethod fun watchInstallInfo(p:Promise)=run(p){WatchInstaller.info(ctx).toString()}
 @ReactMethod fun watchInstallCancel(){WatchInstaller.cancelDiscovery()}
 @ReactMethod fun watchInstall(code:String,address:String,p:Promise)=run(p){WatchInstaller.install(ctx,code,address){emit("NexusWatchInstall",it.toString())}.toString()}
 private var player:android.media.MediaPlayer?=null
 private var playerReady=false
 private var playingId:String?=null
 private var playbackGeneration=0
 private var playbackFocus:android.media.AudioFocusRequest?=null
 private fun releasePlayback(){
  playbackGeneration++;playerReady=false;playingId=null;player?.release();player=null
  playbackFocus?.let{ctx.getSystemService(android.media.AudioManager::class.java).abandonAudioFocusRequest(it)};playbackFocus=null
  NexusRecorderService.setPlayback(ctx,false)
 }
 @ReactMethod fun playRecording(chunkId:String,offsetMs:Double,p:Promise){
  if(!chunkId.matches(Regex("[0-9a-f-]{36}"))){p.reject("PLAYBACK","Choose a recording");return}
  executor.execute{try{
   val local=NexusAudioQueue.get(ctx).localPath(chunkId)?.let{File(it)}?.takeIf{it.exists()}
   val session=if(local==null)JSONObject(store.secureGet("nexus_session")?:throw IllegalStateException("Connect to Nexus first")) else null
   Handler(Looper.getMainLooper()).post{try{
    stopVoice();releasePlayback();val generation=playbackGeneration
    val attributes=android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_MEDIA).setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH).build()
    val manager=ctx.getSystemService(android.media.AudioManager::class.java)
    playbackFocus=android.media.AudioFocusRequest.Builder(android.media.AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attributes).setOnAudioFocusChangeListener{focus->if(focus<0&&playerReady)runCatching{player?.pause()}}.build()
    check(manager.requestAudioFocus(playbackFocus!!)==android.media.AudioManager.AUDIOFOCUS_REQUEST_GRANTED){"Audio playback is unavailable while another app needs audio"}
    NexusRecorderService.setPlayback(ctx,true);playingId=chunkId
    player=android.media.MediaPlayer().apply{
     setAudioAttributes(attributes)
     if(local!=null)setDataSource(local.path) else setDataSource(ctx,Uri.parse(session!!.getString("baseUrl").trimEnd('/')+"/api/audio/chunks/$chunkId/audio"),mapOf("Authorization" to "Bearer "+session.getString("token"),"X-Nexus-Client" to "android"))
     setOnPreparedListener{prepared->
      playerReady=true;prepared.seekTo(offsetMs.toInt().coerceIn(0,prepared.duration.coerceAtLeast(0)))
      val deadline=System.currentTimeMillis()+2500
      fun begin(){
       if(generation!=playbackGeneration){p.reject("PLAYBACK","Playback cancelled");return}
       if(NexusRecorderService.status(ctx).optBoolean("recording")){
        if(System.currentTimeMillis()>deadline){releasePlayback();p.reject("PLAYBACK","The phone microphone did not pause in time");return}
        Handler(Looper.getMainLooper()).postDelayed({begin()},40);return
       }
       prepared.start();p.resolve(true)
      };begin()
     }
     setOnErrorListener{_,_,_->releasePlayback();p.reject("PLAYBACK","This recording could not be played");emit("NexusPlayback",JSONObject().put("state","error").toString());true}
     setOnCompletionListener{releasePlayback();emit("NexusPlayback",JSONObject().put("state","done").put("id",chunkId).toString())}
     prepareAsync()
    }
   }catch(e:Exception){releasePlayback();p.reject("PLAYBACK",e.message)}}
  }catch(e:Exception){p.reject("PLAYBACK",e.message)}}
 }
 @ReactMethod fun playbackStatus(p:Promise){Handler(Looper.getMainLooper()).post{try{p.resolve(JSONObject().put("id",playingId?:JSONObject.NULL).put("ready",playerReady).put("playing",playerReady&&player?.isPlaying==true).put("positionMs",if(playerReady)player?.currentPosition?:0 else 0).put("durationMs",if(playerReady)player?.duration?:0 else 0).toString())}catch(e:Exception){p.reject("PLAYBACK",e.message)}}}
 @ReactMethod fun pausePlayback(paused:Boolean,p:Promise){Handler(Looper.getMainLooper()).post{try{check(playerReady){"Choose a recording first"};if(paused)player?.pause()else{check(playbackFocus!=null&&ctx.getSystemService(android.media.AudioManager::class.java).requestAudioFocus(playbackFocus!!)==android.media.AudioManager.AUDIOFOCUS_REQUEST_GRANTED){"Another app needs audio"};player?.start()};p.resolve(true)}catch(e:Exception){p.reject("PLAYBACK",e.message)}}}
 @ReactMethod fun seekPlayback(positionMs:Double,p:Promise){Handler(Looper.getMainLooper()).post{try{check(playerReady){"Choose a recording first"};player?.seekTo(positionMs.toInt().coerceIn(0,player!!.duration));p.resolve(true)}catch(e:Exception){p.reject("PLAYBACK",e.message)}}}
 @ReactMethod fun stopPlayback(p:Promise){Handler(Looper.getMainLooper()).post{releasePlayback();p.resolve(true)}}
 @ReactMethod fun openAppSettings(){ctx.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+ctx.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))}
 @ReactMethod fun chooseDateTime(initial:Double,withTime:Boolean,p:Promise){Handler(Looper.getMainLooper()).post{
  val activity=ctx.currentActivity;if(activity==null){p.reject("NO_ACTIVITY","Open the app to choose a date");return@post}
  val value=Calendar.getInstance().apply{timeInMillis=if(initial>0)initial.toLong()else System.currentTimeMillis()}
  val dialog=DatePickerDialog(activity,{_,year,month,day->value.set(Calendar.YEAR,year);value.set(Calendar.MONTH,month);value.set(Calendar.DAY_OF_MONTH,day)
   if(withTime){val time=TimePickerDialog(activity,{_,hour,minute->value.set(Calendar.HOUR_OF_DAY,hour);value.set(Calendar.MINUTE,minute);value.set(Calendar.SECOND,0);value.set(Calendar.MILLISECOND,0);p.resolve(value.timeInMillis.toDouble())},value.get(Calendar.HOUR_OF_DAY),value.get(Calendar.MINUTE),android.text.format.DateFormat.is24HourFormat(activity));time.setOnCancelListener{p.resolve(null)};time.show()}
   else p.resolve(value.timeInMillis.toDouble())
  },value.get(Calendar.YEAR),value.get(Calendar.MONTH),value.get(Calendar.DAY_OF_MONTH));dialog.setOnCancelListener{p.resolve(null)};dialog.show()
 }}
 @ReactMethod fun exportReport(id:String,format:String,p:Promise)=run(p){
  require((id=="account"||id.matches(Regex("[0-9a-f-]{36}")))&&format in listOf("json","csv","xlsx","pdf"))
  val session=JSONObject(store.secureGet("nexus_session")?:throw IllegalStateException("Sign in first"));val path=if(id=="account")"/api/account/export" else "/api/reports/$id/export?format=$format"
  val conn=URL(session.getString("baseUrl")+path).openConnection() as HttpURLConnection;conn.setRequestProperty("Authorization","Bearer "+session.getString("token"));conn.connectTimeout=15000;conn.readTimeout=30000;conn.instanceFollowRedirects=false
  try{check(conn.responseCode==200){"Export could not be downloaded. Try JSON or Excel if an Arabic PDF font is not configured."};val folder=File(ctx.cacheDir,"exports").apply{mkdirs()};val file=File(folder,"nexus-$id.$format");conn.inputStream.use{input->file.outputStream().use{output->input.copyTo(output)}};val uri=FileProvider.getUriForFile(ctx,ctx.packageName+".files",file);val mime=when(format){"pdf"->"application/pdf";"xlsx"->"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";"csv"->"text/csv";else->"application/json"};Handler(Looper.getMainLooper()).post{ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM,uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),"Export Nexus report").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))};true}finally{conn.disconnect()}
 }
 // Downloads one recorded conversation's report as a PDF, then opens it (share=false) or shares it.
 private fun conversationPdf(id:String):File {
  require(id.matches(Regex("[0-9a-f-]{36}")))
  val session=JSONObject(store.secureGet("nexus_session")?:throw IllegalStateException("Sign in first"))
  val conn=URL(session.getString("baseUrl")+"/api/audio/conversations/$id/report.pdf?download=1").openConnection() as HttpURLConnection
  conn.setRequestProperty("Authorization","Bearer "+session.getString("token"));conn.setRequestProperty("X-Nexus-Client","android");conn.connectTimeout=15000;conn.readTimeout=90000;conn.instanceFollowRedirects=false
  try{
   val code=conn.responseCode
   check(code==200){if(code==409)"This conversation has no transcript yet." else "The PDF report could not be downloaded ($code)."}
   val name=Regex("filename=\"([^\"]+)\"").find(conn.getHeaderField("Content-Disposition")?:"")?.groupValues?.get(1)?.replace(Regex("[^A-Za-z0-9._-]"),"-")?.takeIf{it.endsWith(".pdf")}?:"nexus-conversation-$id.pdf"
   val folder=File(ctx.cacheDir,"exports").apply{mkdirs()};val file=File(folder,name)
   conn.inputStream.use{input->file.outputStream().use{output->input.copyTo(output)}}
   return file
  }finally{conn.disconnect()}
 }
 @ReactMethod fun exportConversationReport(id:String,share:Boolean,p:Promise)=run(p){
  val file=conversationPdf(id);val uri=FileProvider.getUriForFile(ctx,ctx.packageName+".files",file)
  val send=Intent.createChooser(Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM,uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),"Share conversation report").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
  Handler(Looper.getMainLooper()).post{
   if(share)ctx.startActivity(send)
   else try{ctx.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/pdf").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))}catch(e:android.content.ActivityNotFoundException){ctx.startActivity(send)}
  };true
 }
 private val savingPdf=AtomicBoolean(false)
 private var pdfExport:Pair<File,Promise>?=null
 @ReactMethod fun saveConversationPdf(id:String,p:Promise){
  if(!savingPdf.compareAndSet(false,true)){p.reject("BUSY","A PDF save is already open");return}
  executor.execute{try{
   val file=conversationPdf(id)
   Handler(Looper.getMainLooper()).post{try{
    val activity=ctx.currentActivity?:throw IllegalStateException("Open Nexus to save the PDF")
    pdfExport=Pair(file,p)
    activity.startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/pdf").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,file.name),4815)
   }catch(e:Exception){pdfExport=null;savingPdf.set(false);p.reject("PDF_SAVE",e.message)}}
  }catch(e:Exception){savingPdf.set(false);p.reject("PDF_SAVE",e.message)}}
 }
 @ReactMethod fun getSession(p:Promise)=run(p){store.secureGet("nexus_session")}
 @ReactMethod fun connectPersonal(token:String?,p:Promise)=run(p){PersonalDevice(ctx,store).connect(token)}
 @ReactMethod fun copyText(text:String,p:Promise)=run(p){require(text.length<=100000);(ctx.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(android.content.ClipData.newPlainText("Nexus briefing",text));true}
 @ReactMethod fun ensureSynced(p:Promise)=run(p){store.ensureSynced();NexusAudioQueue.get(ctx).requireUploaded();true}
 @ReactMethod fun setSession(value:String,p:Promise)=run(p){val s=JSONObject(value);val url=Uri.parse(s.getString("baseUrl"));require(url.scheme=="https"||(BuildConfig.DEBUG&&url.scheme=="http")){"Use HTTPS for your Nexus connection"};val old=store.secureGet("nexus_session")?.let{JSONObject(it)};if(old!=null&&old.optString("ownerId")!=s.optString("ownerId")){store.ensureSynced();NexusAudioQueue.get(ctx).requireUploaded();NexusRecorderService.stop(ctx);NexusNotifications.cancelAll(ctx,store);store.clearUserCache()};store.secureSet("nexus_session",value);NexusNotifications.enqueueSync(ctx);true}
 @ReactMethod fun signOut(p:Promise)=run(p){store.ensureSynced();NexusAudioQueue.get(ctx).requireUploaded();NexusRecorderService.stop(ctx);NexusNotifications.cancelAll(ctx,store);store.clearUserCache();NexusWidget.refresh(ctx);true}
 @ReactMethod fun cacheGet(key:String,p:Promise)=run(p){store.cacheGet(key)}
 @ReactMethod fun clearReadCache(p:Promise)=run(p){store.clearReadCache();NexusNotifications.cancelAll(ctx,store);true}
 @ReactMethod fun cacheSet(key:String,value:String,p:Promise)=run(p){store.cacheSet(key,value);if(key=="/settings")RecorderQuietHours.settingsChanged(ctx);if(key in listOf("/settings","/product/today","/product/memory-automation"))NexusWidget.refresh(ctx);true}
 @ReactMethod fun enqueue(value:String,p:Promise)=run(p){store.enqueue(value);true}
 @ReactMethod fun pending(p:Promise)=run(p){store.pending().toString()}
 @ReactMethod fun pendingResult(id:String,status:String,error:String?,p:Promise)=run(p){store.pendingResult(id,status,error);true}
 @ReactMethod fun resolvePending(id:String,replacement:String,p:Promise)=run(p){store.resolvePending(id,replacement);true}
 @ReactMethod fun scheduleNotifications(plan:String,p:Promise)=run(p){NexusNotifications.applyPlan(ctx,store,JSONObject(plan));true}
 @ReactMethod fun status(p:Promise)=run(p){JSONObject().put("notifications",NotificationManagerCompat.from(ctx).areNotificationsEnabled()).put("exactAlarms",Build.VERSION.SDK_INT<31||ctx.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()).put("location",ContextCompat.checkSelfPermission(ctx,Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED).put("timezone",java.util.TimeZone.getDefault().id).put("microphone",NexusRecorderService.permitted(ctx)).toString()}
 @ReactMethod fun autopilotConfigure(config:String,p:Promise)=run(p){
  JSONObject(config);store.cacheSet("autopilot",config)
  // Re-apply the last server plan so replaced worship presets are withdrawn immediately.
  store.cacheGet("notification_plan")?.let{NexusNotifications.applyPlan(ctx,store,JSONObject(it))}
  NexusAutopilot.refreshCalendar(ctx);true
 }
 @ReactMethod fun autopilotApply(group:String,items:String,p:Promise)=run(p){require(group=="worship");NexusAutopilot.applyLocal(ctx,store,group,JSONArray(items));true}
 @ReactMethod fun autopilotStatus(p:Promise)=run(p){NexusAutopilot.status(ctx,store).toString()}
 @ReactMethod fun autopilotTest(p:Promise)=run(p){NexusNotifications.post(ctx,"local:test:"+System.currentTimeMillis(),"Nexus → your watch","If you can read this on your Galaxy Watch, Nexus Autopilot reaches you hands-free.","personal");true}
 @ReactMethod fun batterySettings(){ctx.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,Uri.parse("package:"+ctx.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))}
 @ReactMethod fun exactAlarmSettings(){if(Build.VERSION.SDK_INT>=31)ctx.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+ctx.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))}
 @ReactMethod fun getLocation(p:Promise){
  if(ContextCompat.checkSelfPermission(ctx,Manifest.permission.ACCESS_COARSE_LOCATION)!=PackageManager.PERMISSION_GRANTED){p.reject("LOCATION_DENIED","Location permission is not enabled. Manual location remains available.");return}
  val manager=ctx.getSystemService(Context.LOCATION_SERVICE) as LocationManager;val done=AtomicBoolean(false);val handler=Handler(Looper.getMainLooper())
  val provider=if(manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER))LocationManager.NETWORK_PROVIDER else LocationManager.GPS_PROVIDER
  val listener=object:LocationListener {override fun onLocationChanged(location:Location){if(done.compareAndSet(false,true)){manager.removeUpdates(this);p.resolve(JSONObject().put("latitude",location.latitude).put("longitude",location.longitude).put("accuracy",location.accuracy).put("timestamp",location.time).toString())}};override fun onProviderEnabled(provider:String){};override fun onProviderDisabled(provider:String){};@Deprecated("legacy") override fun onStatusChanged(provider:String,status:Int,extras:Bundle?){} }
  handler.post{try{manager.requestLocationUpdates(provider,0L,0f,listener,Looper.getMainLooper());handler.postDelayed({if(done.compareAndSet(false,true)){manager.removeUpdates(listener);p.reject("LOCATION_TIMEOUT","Location could not be refreshed. Your previous location is retained.")}},15000)}catch(e:Exception){if(done.compareAndSet(false,true))p.reject("LOCATION_UNAVAILABLE","Enable system location or use manual coordinates.")}}
 }
 private fun readShared(intent:Intent?):String? {if(intent==null)return null;val identity=System.identityHashCode(intent);if(identity==lastIntent)return null;val text=intent.getStringExtra(Intent.EXTRA_TEXT);val uri=if(Build.VERSION.SDK_INT>=33)intent.getParcelableExtra(Intent.EXTRA_STREAM,Uri::class.java)else @Suppress("DEPRECATION") (intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM));if(intent.action!=Intent.ACTION_SEND)return null
  val content=text?:uri?.let{readText(it)}?:return null;require(content.length<=500000){"Choose a transcript smaller than 500 KB"};lastIntent=identity;return JSONObject().put("title",intent.getStringExtra(Intent.EXTRA_SUBJECT)?:"Shared transcript").put("text",content).put("filename","shared-transcript.txt").toString()
 }
 private fun readText(uri:Uri):String {val stream=ctx.contentResolver.openInputStream(uri)?:throw IllegalStateException("File cannot be opened");stream.use{val out=java.io.ByteArrayOutputStream();val buffer=ByteArray(8192);while(out.size()<=500000){val count=it.read(buffer,0,minOf(buffer.size,500001-out.size()));if(count<0)break;out.write(buffer,0,count)};val bytes=out.toByteArray();require(bytes.size<=500000){"Choose a text file smaller than 500 KB"};return String(bytes,Charsets.UTF_8)}}
 @ReactMethod fun consumeShare(p:Promise)=run(p){readShared(ctx.currentActivity?.intent)}
 @ReactMethod fun pickTranscript(p:Promise){if(picker!=null){p.reject("BUSY","A file picker is already open");return};val activity=ctx.currentActivity;if(activity==null){p.reject("NO_ACTIVITY","Open the app to choose a file");return};picker=p;activity.startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).setType("text/*").addCategory(Intent.CATEGORY_OPENABLE),4812)}
 private var dictation:Promise?=null
 private var audioPicker:Promise?=null
 private var audioRecord:String?=null
 @ReactMethod fun attachMeetingAudio(id:String,p:Promise){
  if(!id.matches(Regex("[0-9a-f-]{36}"))){p.reject("MEETING","Choose a saved meeting");return}
  if(audioPicker!=null){p.reject("BUSY","A file picker is already open");return}
  val activity=ctx.currentActivity?:run{p.reject("NO_ACTIVITY","Open the meeting first");return}
  audioPicker=p;audioRecord=id
  try{activity.startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).setType("audio/*").addCategory(Intent.CATEGORY_OPENABLE),4814)}catch(e:Exception){audioPicker=null;audioRecord=null;p.reject("AUDIO_PICKER","Audio files could not be opened")}
 }
 private fun uploadAudio(uri:Uri,id:String):String{
  var name="meeting-audio";ctx.contentResolver.query(uri,arrayOf(android.provider.OpenableColumns.DISPLAY_NAME),null,null,null)?.use{if(it.moveToFirst())name=it.getString(0)}
  val mime=ctx.contentResolver.getType(uri)?:"audio/mpeg"
  val bytes=ctx.contentResolver.openInputStream(uri)?.use{input->val out=java.io.ByteArrayOutputStream();val buffer=ByteArray(16384);while(out.size()<=52428800){val n=input.read(buffer,0,minOf(buffer.size,52428801-out.size()));if(n<0)break;out.write(buffer,0,n)};require(out.size() in 1..52428800){"Choose audio no larger than 50 MB"};out.toByteArray()}?:throw IllegalStateException("Audio file cannot be read")
  var session=JSONObject(store.secureGet("nexus_session")?:throw IllegalStateException("Reconnect to Nexus first"))
  for(attempt in 0..1){
   val url=URL(session.getString("baseUrl")+"/api/meetings/$id/audio");require(url.protocol=="https"||(BuildConfig.DEBUG&&url.protocol=="http"))
   val conn=url.openConnection() as HttpURLConnection
   conn.instanceFollowRedirects=false;conn.connectTimeout=15000;conn.readTimeout=120000;conn.requestMethod="POST";conn.doOutput=true;conn.setFixedLengthStreamingMode(bytes.size)
   conn.setRequestProperty("Authorization","Bearer "+session.getString("token"));conn.setRequestProperty("X-Nexus-Client","android");conn.setRequestProperty("Content-Type",mime);conn.setRequestProperty("X-File-Name",java.net.URLEncoder.encode(name,"UTF-8").replace("+","%20"))
   try{conn.outputStream.use{it.write(bytes)};if(conn.responseCode==401&&attempt==0){session=JSONObject(PersonalDevice(ctx,store).connect());continue};check(conn.responseCode in 200..299){"Audio could not be saved. Your original file is unchanged."};return conn.inputStream.bufferedReader().use{it.readText()}}finally{conn.disconnect()}
  }
  throw IllegalStateException("Reconnect to Nexus and try again")
 }
 @ReactMethod fun dictate(language:String,p:Promise){
  if(dictation!=null){p.reject("BUSY","A voice request is already open");return}
  val activity=ctx.currentActivity;if(activity==null){p.reject("NO_ACTIVITY","Open Nexus to speak a request");return}
  dictation=p
  try{activity.startActivityForResult(Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL,android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE,language).putExtra(android.speech.RecognizerIntent.EXTRA_PROMPT,"Tell Nexus what you need"),4813)}catch(_:android.content.ActivityNotFoundException){dictation=null;p.reject("VOICE_UNAVAILABLE","Voice input is not installed. You can use your keyboard microphone or type your request.")}
 }
 override fun onActivityResult(activity:Activity,requestCode:Int,resultCode:Int,data:Intent?){
  if(requestCode==4815){val pending=pdfExport;pdfExport=null;savingPdf.set(false);if(pending==null)return;val(file,p)=pending;if(resultCode!=Activity.RESULT_OK||data?.data==null){p.resolve(false);return};run(p){val output=ctx.contentResolver.openOutputStream(data.data!!,"wt")?:throw IllegalStateException("The selected file could not be opened");output.use{out->file.inputStream().use{it.copyTo(out)}};true};return}

  if(requestCode==4814){val p=audioPicker;val id=audioRecord;audioPicker=null;audioRecord=null;if(p==null)return;if(resultCode!=Activity.RESULT_OK||data?.data==null||id==null){p.resolve(null);return};run(p){uploadAudio(data.data!!,id)};return}
  if(requestCode==4813){val p=dictation;dictation=null;p?.resolve(if(resultCode==Activity.RESULT_OK)data?.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.take(12000) else null);return}
  if(requestCode!=4812)return;val p=picker?:return;picker=null;if(resultCode!=Activity.RESULT_OK||data?.data==null){p.resolve(null);return};run(p){JSONObject().put("title","Imported transcript").put("filename","selected-transcript.txt").put("text",readText(data.data!!)).toString()}}
 override fun onNewIntent(intent:Intent){ctx.currentActivity?.intent=intent;try{readShared(intent)?.let{emit("NexusSharedText",it)}}catch(_:Exception){emit("NexusShareError","Unable to import this file. Choose a UTF-8 text transcript smaller than 500 KB.")}}
 private var voiceGeneration=0
 private var voicePromise:Promise?=null
 private fun stopVoice(){
  voiceGeneration++;tts?.stop();tts?.shutdown();tts=null
  voicePromise?.resolve(false);voicePromise=null
  if(player==null)releasePlayback()
 }
 @ReactMethod fun speak(text:String,language:String,p:Promise){
  if(text.length>60000){p.reject("TEXT_TOO_LONG","Choose a shorter section to listen to");return}
  Handler(Looper.getMainLooper()).post{
   stopVoice();releasePlayback();voicePromise=p;val generation=voiceGeneration
   fun fail(message:String){if(generation==voiceGeneration){voicePromise?.reject("VOICE_UNAVAILABLE",message);voicePromise=null;stopVoice()}}
   tts=TextToSpeech(ctx){status->Handler(Looper.getMainLooper()).post{
    if(generation!=voiceGeneration)return@post
    val engine=tts?:return@post
    if(status!=TextToSpeech.SUCCESS){fail("Android text-to-speech is unavailable");return@post}
    val locale=Locale.forLanguageTag(language)
    val voice=engine.voices?.filter{!it.isNetworkConnectionRequired&&it.locale.language==locale.language&&!(it.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)?:false)}?.maxByOrNull{it.quality}
    if(voice==null||engine.setVoice(voice)==TextToSpeech.ERROR){fail("Install an offline voice for this language in Android settings");return@post}
    val attributes=android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_MEDIA).setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH).build()
    engine.setAudioAttributes(attributes)
    playbackFocus=android.media.AudioFocusRequest.Builder(android.media.AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attributes).setOnAudioFocusChangeListener{if(it<0)Handler(Looper.getMainLooper()).post{stopVoice()}}.build()
    if(ctx.getSystemService(android.media.AudioManager::class.java).requestAudioFocus(playbackFocus!!)!=android.media.AudioManager.AUDIOFOCUS_REQUEST_GRANTED){fail("Another app needs audio");return@post}
    val chunks=text.chunked(minOf(3000,TextToSpeech.getMaxSpeechInputLength()-1))
    engine.setOnUtteranceProgressListener(object:android.speech.tts.UtteranceProgressListener(){
     override fun onStart(id:String?){}
     override fun onDone(id:String?){if(id=="nexus-answer-${chunks.lastIndex}")Handler(Looper.getMainLooper()).post{if(generation==voiceGeneration)stopVoice()}}
     @Deprecated("Platform callback") override fun onError(id:String?){Handler(Looper.getMainLooper()).post{fail("Android could not read this text")}}
    })
    NexusRecorderService.setPlayback(ctx,true)
    val deadline=System.currentTimeMillis()+2500
    fun begin(){
     if(generation!=voiceGeneration)return
     if(NexusRecorderService.status(ctx).optBoolean("recording")){if(System.currentTimeMillis()>=deadline)fail("The microphone did not pause in time")else Handler(Looper.getMainLooper()).postDelayed({begin()},40);return}
     for((index,part) in chunks.withIndex())if(engine.speak(part,if(index==0)TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD,null,"nexus-answer-$index")==TextToSpeech.ERROR){fail("Android could not read this text");return}
     voicePromise?.resolve(true);voicePromise=null
     if(chunks.isEmpty())stopVoice()
    };begin()
   }}
  }
 }
 @ReactMethod fun stopSpeech(p:Promise){Handler(Looper.getMainLooper()).post{stopVoice();p.resolve(true)}}
 @ReactMethod fun stopSpeaking(){Handler(Looper.getMainLooper()).post{stopVoice()}}
 @ReactMethod fun chatAccounts(p:Promise)=run(p){chat.list().toString()}
 @ReactMethod fun chatAuthorize(clientId:String?,p:Promise)=run(p){chat.authorize(clientId).toString()}
 @ReactMethod fun chatSelect(clientId:String,p:Promise)=run(p){chat.select(clientId).toString()}
 @ReactMethod fun chatDisconnect(clientId:String,p:Promise)=run(p){chat.disconnect(clientId).toString()}
 @ReactMethod fun chatModels(p:Promise)=run(p){chat.models().toString()}
 @ReactMethod fun chatInfer(request:String,requestId:String,p:Promise)=run(p){chat.infer(JSONObject(request),{phase->emit("NexusChatProgress",JSONObject().put("requestId",requestId).put("phase",phase).toString())}){delta->emit("NexusChatDelta",JSONObject().put("requestId",requestId).put("delta",delta).toString())}.toString()}
 @ReactMethod fun chatCancel(){chat.cancel()}
 override fun invalidate(){NexusRecorderService.listener=null;stopVoice();releasePlayback();chat.cancel();tts?.stop();tts?.shutdown();ctx.removeActivityEventListener(this);executor.shutdownNow();super.invalidate()}
}
