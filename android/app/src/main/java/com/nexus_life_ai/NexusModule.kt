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
 init{ctx.addActivityEventListener(this);NexusNotifications.channel(ctx);NexusNotifications.enqueueSync(ctx)}
 override fun getName()="NexusNative"
 private fun run(p:Promise,fn:()->Any?){executor.execute{try{p.resolve(fn())}catch(e:Exception){p.reject("NEXUS_ERROR",e.message?:"Operation could not be completed")}}}
 private fun emit(name:String,value:String){ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(name,value)}
 @ReactMethod fun addListener(name:String){}
 @ReactMethod fun removeListeners(count:Int){}
 @ReactMethod fun uuid(p:Promise){p.resolve(UUID.randomUUID().toString())}
 @ReactMethod fun captureService(enabled:Boolean,p:Promise){try{if(enabled){check(ctx.currentActivity!=null){"Open Nexus to start transcription"};NexusCaptureService.start(ctx)}else NexusCaptureService.stop(ctx);p.resolve(true)}catch(e:Exception){p.reject("CAPTURE_SERVICE",e.message)}}
 @ReactMethod fun captureServiceStatus(p:Promise){p.resolve(NexusCaptureService.active)}
 @ReactMethod fun captureStandbyStatus(p:Promise){p.resolve(JSONObject().put("active",NexusCaptureService.active).put("automatic",store.secureGet("capture_automatic")!="false").toString())}
 @ReactMethod fun captureAutomatic(enabled:Boolean,p:Promise){try{store.secureSet("capture_automatic",enabled.toString());if(!enabled)NexusCaptureService.stop(ctx);p.resolve(true)}catch(e:Exception){p.reject("CAPTURE_STANDBY",e.message)}}
 @ReactMethod fun glassesSession(enabled:Boolean,p:Promise){try{if(enabled){check(ctx.currentActivity!=null){"Open Nexus to start a glasses session"};NexusGlassesService.start(ctx)}else NexusGlassesService.stop(ctx);store.secureSet("glasses_automatic",enabled.toString());p.resolve(true)}catch(e:Exception){p.reject("GLASSES_SESSION",e.message)}}
 @ReactMethod fun glassesSessionStatus(p:Promise){p.resolve(JSONObject().put("active",NexusGlassesService.until>System.currentTimeMillis()).put("until",NexusGlassesService.until).put("automatic",store.secureGet("glasses_automatic")!="false").toString())}
 @ReactMethod fun openMemoMind(p:Promise){try{val intent=ctx.packageManager.getLaunchIntentForPackage("com.memomind.ai.aphrodite")?:throw IllegalStateException("Install the official MemoMind app first");ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));p.resolve(true)}catch(e:Exception){p.reject("MEMOMIND_UNAVAILABLE",e.message)}}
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
 @ReactMethod fun getSession(p:Promise)=run(p){store.secureGet("nexus_session")}
 @ReactMethod fun connectPersonal(token:String?,p:Promise)=run(p){PersonalDevice(ctx,store).connect(token)}
 @ReactMethod fun copyText(text:String,p:Promise)=run(p){require(text.length<=100000);(ctx.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(android.content.ClipData.newPlainText("Nexus briefing",text));true}
 @ReactMethod fun ensureSynced(p:Promise)=run(p){store.ensureSynced();true}
 @ReactMethod fun setSession(value:String,p:Promise)=run(p){val s=JSONObject(value);val url=Uri.parse(s.getString("baseUrl"));require(url.scheme=="https"||(BuildConfig.DEBUG&&url.scheme=="http")){"Use HTTPS for your Nexus connection"};val old=store.secureGet("nexus_session")?.let{JSONObject(it)};if(old!=null&&old.optString("ownerId")!=s.optString("ownerId")){store.ensureSynced();NexusNotifications.cancelAll(ctx,store);store.clearUserCache()};store.secureSet("nexus_session",value);NexusNotifications.enqueueSync(ctx);true}
 @ReactMethod fun signOut(p:Promise)=run(p){store.ensureSynced();NexusGlassesService.stop(ctx);NexusNotifications.cancelAll(ctx,store);store.clearUserCache();true}
 @ReactMethod fun cacheGet(key:String,p:Promise)=run(p){store.cacheGet(key)}
 @ReactMethod fun cacheSet(key:String,value:String,p:Promise)=run(p){store.cacheSet(key,value);true}
 @ReactMethod fun enqueue(value:String,p:Promise)=run(p){store.enqueue(value);true}
 @ReactMethod fun pending(p:Promise)=run(p){store.pending().toString()}
 @ReactMethod fun pendingResult(id:String,status:String,error:String?,p:Promise)=run(p){store.pendingResult(id,status,error);true}
 @ReactMethod fun resolvePending(id:String,replacement:String,p:Promise)=run(p){store.resolvePending(id,replacement);true}
 @ReactMethod fun scheduleNotifications(plan:String,p:Promise)=run(p){NexusNotifications.applyPlan(ctx,store,JSONObject(plan));true}
 @ReactMethod fun status(p:Promise)=run(p){JSONObject().put("notifications",NotificationManagerCompat.from(ctx).areNotificationsEnabled()).put("exactAlarms",Build.VERSION.SDK_INT<31||ctx.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()).put("location",ContextCompat.checkSelfPermission(ctx,Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED).put("timezone",java.util.TimeZone.getDefault().id).put("memomindConnection","unverified").put("audioRoute","system_managed").toString()}
 @ReactMethod fun exactAlarmSettings(){if(Build.VERSION.SDK_INT>=31)ctx.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+ctx.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))}
 @ReactMethod fun getLocation(p:Promise){
  if(ContextCompat.checkSelfPermission(ctx,Manifest.permission.ACCESS_COARSE_LOCATION)!=PackageManager.PERMISSION_GRANTED){p.reject("LOCATION_DENIED","Location permission is not enabled. Manual location remains available.");return}
  val manager=ctx.getSystemService(Context.LOCATION_SERVICE) as LocationManager;val done=AtomicBoolean(false);val handler=Handler(Looper.getMainLooper())
  val provider=if(manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER))LocationManager.NETWORK_PROVIDER else LocationManager.GPS_PROVIDER
  val listener=object:LocationListener {override fun onLocationChanged(location:Location){if(done.compareAndSet(false,true)){manager.removeUpdates(this);p.resolve(JSONObject().put("latitude",location.latitude).put("longitude",location.longitude).put("accuracy",location.accuracy).put("timestamp",location.time).toString())}};override fun onProviderEnabled(provider:String){};override fun onProviderDisabled(provider:String){};@Deprecated("legacy") override fun onStatusChanged(provider:String,status:Int,extras:Bundle?){} }
  handler.post{try{manager.requestLocationUpdates(provider,0L,0f,listener,Looper.getMainLooper());handler.postDelayed({if(done.compareAndSet(false,true)){manager.removeUpdates(listener);p.reject("LOCATION_TIMEOUT","Location could not be refreshed. Your previous location is retained.")}},15000)}catch(e:Exception){if(done.compareAndSet(false,true))p.reject("LOCATION_UNAVAILABLE","Enable system location or use manual coordinates.")}}
 }
 private fun readShared(intent:Intent?):String? {if(intent==null)return null;val identity=System.identityHashCode(intent);if(identity==lastIntent)return null;val text=intent.getStringExtra(Intent.EXTRA_TEXT);val uri=if(Build.VERSION.SDK_INT>=33)intent.getParcelableExtra(Intent.EXTRA_STREAM,Uri::class.java)else @Suppress("DEPRECATION") (intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM));if(intent.action!=Intent.ACTION_SEND)return null
  val content=text?:uri?.let{readText(it)}?:return null;require(content.length<=500000){"Choose a transcript smaller than 500 KB"};lastIntent=identity;return JSONObject().put("title",intent.getStringExtra(Intent.EXTRA_SUBJECT)?:"MemoMind import").put("text",content).put("filename","shared-transcript.txt").toString()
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
  if(requestCode==4814){val p=audioPicker;val id=audioRecord;audioPicker=null;audioRecord=null;if(p==null)return;if(resultCode!=Activity.RESULT_OK||data?.data==null||id==null){p.resolve(null);return};run(p){uploadAudio(data.data!!,id)};return}
  if(requestCode==4813){val p=dictation;dictation=null;p?.resolve(if(resultCode==Activity.RESULT_OK)data?.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.take(12000) else null);return}
  if(requestCode!=4812)return;val p=picker?:return;picker=null;if(resultCode!=Activity.RESULT_OK||data?.data==null){p.resolve(null);return};run(p){JSONObject().put("title","Imported transcript").put("filename","selected-transcript.txt").put("text",readText(data.data!!)).toString()}}
 override fun onNewIntent(intent:Intent){ctx.currentActivity?.intent=intent;try{readShared(intent)?.let{emit("NexusSharedText",it)}}catch(_:Exception){emit("NexusShareError","Unable to import this file. Choose a UTF-8 text transcript smaller than 500 KB.")}}
 @ReactMethod fun speak(text:String,language:String,p:Promise){
  if(text.length>60000){p.reject("TEXT_TOO_LONG","Choose a shorter section to listen to");return}
  Handler(Looper.getMainLooper()).post{tts?.stop();tts?.shutdown();tts=TextToSpeech(ctx){status->
   if(status!=TextToSpeech.SUCCESS){p.reject("VOICE_UNAVAILABLE","Android text-to-speech is unavailable")}else{
    val result=tts?.setLanguage(Locale.forLanguageTag(language))
    if(result==TextToSpeech.LANG_MISSING_DATA||result==TextToSpeech.LANG_NOT_SUPPORTED)p.reject("VOICE_UNAVAILABLE","This language voice is not installed")else{
     val chunks=text.chunked(minOf(3000,TextToSpeech.getMaxSpeechInputLength()-1))
     var failed=false
     chunks.forEachIndexed{index,part->if(tts?.speak(part,if(index==0)TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD,null,"nexus-answer-$index")==TextToSpeech.ERROR)failed=true}
     if(failed)p.reject("VOICE_UNAVAILABLE","Android could not read this text")else p.resolve(true)
    }
   }
  }}
 }
 @ReactMethod fun stopSpeech(p:Promise){Handler(Looper.getMainLooper()).post{tts?.stop();p.resolve(true)}}
 @ReactMethod fun stopSpeaking(){tts?.stop()}
 @ReactMethod fun chatAccounts(p:Promise)=run(p){chat.list().toString()}
 @ReactMethod fun chatAuthorize(clientId:String?,p:Promise)=run(p){chat.authorize(clientId).toString()}
 @ReactMethod fun chatSelect(clientId:String,p:Promise)=run(p){chat.select(clientId).toString()}
 @ReactMethod fun chatDisconnect(clientId:String,p:Promise)=run(p){chat.disconnect(clientId).toString()}
 @ReactMethod fun chatModels(p:Promise)=run(p){chat.models().toString()}
 @ReactMethod fun chatInfer(request:String,requestId:String,p:Promise)=run(p){chat.infer(JSONObject(request),{phase->emit("NexusChatProgress",JSONObject().put("requestId",requestId).put("phase",phase).toString())}){delta->emit("NexusChatDelta",JSONObject().put("requestId",requestId).put("delta",delta).toString())}.toString()}
 @ReactMethod fun chatCancel(){chat.cancel()}
 override fun invalidate(){chat.cancel();tts?.stop();tts?.shutdown();ctx.removeActivityEventListener(this);executor.shutdownNow();super.invalidate()}
}
