package com.nexus_life_ai.wear

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material.*
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.util.Date
import java.util.UUID

object WatchAssistant {
 fun submit(context:Context,value:JSONObject){
  if(!value.has("id"))value.put("id",UUID.randomUUID().toString())
  val key="request:"+value.getString("id")
  WatchVault.put(context,key,value.toString())
  WatchRecorderService.prefs(context).edit().putString("lastRequest","Saved on watch. Waiting for phone.").apply()
  val request=PutDataMapRequest.create("/nexus/watch/request/"+value.getString("id")).apply{dataMap.putString("value",value.toString())}.asPutDataRequest().setUrgent()
  Wearable.getDataClient(context).putDataItem(request).addOnSuccessListener{
   WatchRecorderService.prefs(context).edit().remove(key).putString("lastRequest","Queued for your phone").apply()
  }.addOnFailureListener{WatchRecorderService.prefs(context).edit().putString("lastRequest","Saved offline. Will retry.").apply()}
 }
 fun retry(context:Context){WatchRecorderService.prefs(context).all.keys.filter{it.startsWith("request:")}.forEach{key->runCatching{WatchVault.get(context,key)?.let{submit(context,JSONObject(it))}}}}
}

@Composable
fun WatchHome(tick:Int,initialPage:String,onToggle:()->Unit,onPause:()->Unit,onDictate:(String)->Unit){
 val context=LocalContext.current
 var page by remember(initialPage){mutableStateOf(if(initialPage=="record")"record" else "today")}
 var privateHere by remember{mutableStateOf(WatchRecorderService.prefs(context).getBoolean("privateHere",false))}
 var data by remember{mutableStateOf(JSONObject())}
 var pending by remember{mutableStateOf("")}
 var confirm by remember{mutableStateOf<JSONObject?>(null)}
 var speechState by remember{mutableStateOf("")}
 val speech=remember{WatchSpeech(context){speechState=it}}
 DisposableEffect(Unit){onDispose{speech.stop()}}
 LaunchedEffect(privateHere,data.optBoolean("private",true),page){if(privateHere||data.optBoolean("private",true)||page!="today")speech.stop()}
 LaunchedEffect(tick){while(true){data=runCatching{JSONObject(WatchVault.get(context,"intelligence")?:"{}").let{if(it.optLong("expiresAt",Long.MAX_VALUE)<System.currentTimeMillis())JSONObject().put("private",true)else it}}.getOrDefault(JSONObject());pending=WatchRecorderService.prefs(context).getString("lastRequest","")?:"";delay(1000)}}
 if(page=="record"){WatchScreen(tick,onToggle,onPause){page="today"};return}
 val ar=data.optString("language",java.util.Locale.getDefault().language).startsWith("ar")
 fun t(en:String,arabic:String)=if(ar)arabic else en
 val list=rememberScalingLazyListState()
 Scaffold(modifier=Modifier.background(Color(0xFF101114)),timeText={TimeText()},positionIndicator={PositionIndicator(scalingLazyListState=list)}){
  ScalingLazyColumn(state=list,modifier=Modifier.fillMaxSize(),verticalArrangement=Arrangement.spacedBy(8.dp)){
   item{Text("nexus.",fontSize=25.sp,fontWeight=FontWeight.Bold)}
   item{Chip(onClick={page="record"},label={Text(t("Listening controls","التحكم في التسجيل"))},colors=ChipDefaults.chipColors(backgroundColor=Color(0xFF6351E7)),modifier=Modifier.fillMaxWidth())}
   item{Chip(onClick={onDictate("ask")},label={Text(t("Ask Nexus","اسأل نيكسس"))},secondaryLabel={Text(t("A short answer from your phone","إجابة مختصرة من هاتفك"))},modifier=Modifier.fillMaxWidth())}
   item{Chip(onClick={onDictate("capture")},label={Text(t("Capture a thought","احفظ فكرة"))},modifier=Modifier.fillMaxWidth())}
   if(pending.isNotEmpty())item{Text(WatchLanguage.status(context,pending),color=Color(0xFFABA8B8),fontSize=12.sp,textAlign=TextAlign.Center)}
   item{Chip(onClick={privateHere=!privateHere;WatchRecorderService.prefs(context).edit().putBoolean("privateHere",privateHere).apply()},label={Text(if(privateHere)t("Show previews","إظهار المعاينات") else t("Hide previews here","إخفاء المعاينات هنا"))},modifier=Modifier.fillMaxWidth())}
   if(privateHere||data.optBoolean("private",true)){
    item{Text(t("Enable watch previews in your phone's Privacy settings to see agendas, commitments and answers.","فعّل معاينات الساعة من إعدادات الخصوصية على هاتفك لعرض المواعيد والالتزامات والإجابات."),fontSize=14.sp,textAlign=TextAlign.Center)}
   }else{
    val answers=data.optJSONArray("answers")?:JSONArray()
    for(i in 0 until answers.length()){
     val answer=answers.getJSONObject(i)
     item{Column(Modifier.fillMaxWidth().padding(8.dp)){Text(if(answer.optString("status")=="completed")"Nexus" else t("Processing","جارٍ المعالجة"),color=Color(0xFFA497FF),fontSize=13.sp);Text(answer.optString("text"),fontSize=16.sp)}}
     if(answer.optString("status")=="completed"&&answer.optString("text").isNotBlank())item{Chip(onClick={speech.speak(answer.optString("text"),data.optString("language","en"))},label={Text(t("Read aloud","قراءة بصوت عالٍ"))},modifier=Modifier.fillMaxWidth())}
    }
    if(speechState.isNotBlank()){
     item{Text(speechState,fontSize=12.sp,textAlign=TextAlign.Center)}
     item{Chip(onClick={speech.stop()},label={Text(t("Stop voice","إيقاف الصوت"))},modifier=Modifier.fillMaxWidth())}
    }
    item{Text(t("Up next","القادم"),fontSize=18.sp,fontWeight=FontWeight.Bold)}
    val agenda=data.optJSONArray("agenda")?:JSONArray()
    if(agenda.length()==0)item{Text(t("No upcoming events","لا توجد مواعيد قادمة"),color=Color.Gray,fontSize=14.sp)}
    for(i in 0 until agenda.length()){
     val event=agenda.getJSONObject(i)
     item{Column(Modifier.fillMaxWidth().padding(6.dp)){Text(event.optString("title"),fontSize=16.sp);Text(runCatching{android.text.format.DateFormat.getTimeFormat(context).format(Date.from(Instant.parse(event.getString("starts_at"))))}.getOrDefault(""),color=Color(0xFFA497FF),fontSize=14.sp)}}
    }
    item{Text(t("Commitments","الالتزامات"),fontSize=18.sp,fontWeight=FontWeight.Bold)}
    val actions=data.optJSONArray("actions")?:JSONArray()
    if(actions.length()==0)item{Text(t("No open commitments","لا توجد التزامات مفتوحة"),color=Color.Gray,fontSize=14.sp)}
    for(i in 0 until actions.length()){
     val action=actions.getJSONObject(i)
     item{Chip(onClick={confirm=action},label={Text(action.optString("title"),maxLines=3)},secondaryLabel={Text(t("Mark complete","تحديد كمكتمل"))},modifier=Modifier.fillMaxWidth())}
    }
    confirm?.let{action->
     item{Chip(onClick={WatchAssistant.submit(context,JSONObject().put("kind","complete").put("recordId",action.getString("id")).put("version",action.getInt("version")));confirm=null},label={Text(t("Confirm completion","تأكيد الإكمال"))},colors=ChipDefaults.chipColors(backgroundColor=Color(0xFF6351E7)),modifier=Modifier.fillMaxWidth())}
     item{Chip(onClick={confirm=null},label={Text(t("Cancel","إلغاء"))},modifier=Modifier.fillMaxWidth())}
    }
    item{Text(t("Synced ","آخر مزامنة ")+data.optString("updatedAt").take(16).replace('T',' '),color=Color.Gray,fontSize=11.sp,textAlign=TextAlign.Center)}
   }
  }
 }
}
