package com.nexus_life_ai

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.concurrent.Executors

/** Launcher-owned RemoteViews. No transcript, summary or memory content leaves private storage. */
class NexusWidget:AppWidgetProvider() {
 override fun onUpdate(context:Context,manager:AppWidgetManager,ids:IntArray){updateNow(context);NexusCompanionWorker.enqueue(context)}
 override fun onAppWidgetOptionsChanged(context:Context,manager:AppWidgetManager,id:Int,options:Bundle){updateNow(context)}
 override fun onEnabled(context:Context){NexusNotifications.enqueueSync(context)}
 companion object {
  private val handler=Handler(Looper.getMainLooper())
  private val executor=Executors.newSingleThreadExecutor()
  private var pending:Runnable?=null
  fun ids(context:Context)=AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context,NexusWidget::class.java))
  @Synchronized fun refresh(context:Context){
   val app=context.applicationContext
   pending?.let{handler.removeCallbacks(it)}
   pending=Runnable{executor.execute{runCatching{updateNow(app)}}}.also{handler.postDelayed(it,250)}
  }
  fun pin(context:Context):Boolean {
   val manager=AppWidgetManager.getInstance(context)
   return Build.VERSION.SDK_INT>=26 && manager.isRequestPinAppWidgetSupported && manager.requestPinAppWidget(ComponentName(context,NexusWidget::class.java),null,null)
  }
  private fun open(context:Context,destination:String)=PendingIntent.getActivity(context,700+destination.hashCode(),
    Intent(Intent.ACTION_VIEW,Uri.parse("nexuslife://widget/$destination"),context,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  private fun command(context:Context,action:String)=PendingIntent.getBroadcast(context,800+action.hashCode(),
    Intent(context,NexusWidgetAction::class.java).setAction("com.nexus_life_ai.widget.$action"),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  fun updateNow(context:Context){
   val manager=AppWidgetManager.getInstance(context);val ids=ids(context);if(ids.isEmpty())return
   val store=NexusStore(context)
   try {
    val now=System.currentTimeMillis();val signedIn=store.secureGet("nexus_session")!=null
    fun cached(key:String)=runCatching{JSONObject(store.cacheGet(key)?:"{}").takeIf{signedIn&&WidgetState.fresh(store.cacheUpdated(key),now)}}.getOrNull()
    val preferences=runCatching{JSONObject(store.cacheGet("/settings")?:"{}").optJSONObject("preferences")}.getOrNull()
    val ar=preferences?.optString("language")?.startsWith("ar")==true
    fun t(en:String,arabic:String)=if(ar)arabic else en
    val locale=if(ar)Locale.forLanguageTag("ar") else Locale.ENGLISH
    val zone=runCatching{ZoneId.of(preferences?.optString("timezone")?:"")}.getOrDefault(ZoneId.systemDefault())
    val date=Instant.ofEpochMilli(now).atZone(zone)
    val today=cached("/product/today")?.takeIf{it.optString("date")==date.toLocalDate().toString()}
    val memory=cached("/product/memory-automation")
    val recorder=NexusRecorderService.status(context);val config=recorder.getJSONObject("config");val quiet=recorder.optJSONObject("quietHours")
    val state=WidgetState.recording(signedIn,config.optBoolean("enabled"),recorder.optBoolean("permitted"),recorder.optBoolean("running"),quiet?.optBoolean("configured")==true,quiet?.optBoolean("active")==true,
      config.optLong("pausedUntil"),recorder.optBoolean("silenced"),recorder.optBoolean("recording"),recorder.optBoolean("playbackActive"),now)
    val status=when(state.state){
     "connect"->t("Connect to Nexus","اربط حساب نيكسس")
     "permission"->t("Microphone permission needed","يلزم إذن الميكروفون")
     "off"->t("Ready to listen","جاهز للاستماع")
     "schedule"->t("Waiting for your schedule","بانتظار إعداد المواعيد")
     "quiet"->t("Quiet hours","وقت الهدوء")
     "paused"->t("Recording paused","التسجيل متوقف مؤقتًا")
     "resume"->t("Tap to resume recording","اضغط لاستئناف التسجيل")
     "playback"->t("Paused during playback","متوقف أثناء التشغيل")
     "busy"->t("Microphone in use","الميكروفون مستخدم")
     "starting"->t("Preparing microphone","جارٍ تجهيز الميكروفون")
     else->t("Listening","جارٍ الاستماع")
    }
    val memoryText=when(memory?.optString("state")){
     "paused"->t("Automatic analysis paused","التحليل التلقائي متوقف")
     "privacy"->t("Choose source access in Settings","حدد صلاحيات المصادر في الإعدادات")
     "processing"->t("Summarizing and remembering…","جارٍ التلخيص والتذكر…")
     "waiting"->t("Conversations queued for analysis","محادثات بانتظار التحليل")
     "ready"->t("Automatic memory is on","الذاكرة التلقائية مفعّلة")
     else->t("Open Nexus to refresh","افتح نيكسس للتحديث")
    }
    val agenda=today?.optJSONArray("agenda")
    val upcoming=(0 until (agenda?.length()?:0)).mapNotNull{agenda?.optJSONObject(it)}.filter{
      !it.optBoolean("cancelled")&&runCatching{Instant.parse(it.optString("ends_at")).toEpochMilli()>now}.getOrDefault(false)
    }.sortedBy{it.optString("starts_at")}.take(2)
    val titles=store.cacheGet("widget:agenda-titles")=="true"
    val agendaText=if(preferences?.optBoolean("calendarSync")!=true)t("Connect your calendar in Settings.","اربط التقويم في الإعدادات.") else if(today==null)t("Open Nexus for your latest agenda.","افتح نيكسس لعرض أحدث جدول.") else if(upcoming.isEmpty())t("Nothing else on your calendar today.","لا توجد مواعيد أخرى اليوم.") else upcoming.joinToString("\n\n"){
      val time=runCatching{Instant.parse(it.optString("starts_at")).atZone(zone).format(DateTimeFormatter.ofPattern("HH:mm",locale))}.getOrDefault("")
      val title=if(titles&&it.optString("classification")!="restricted")it.optString("title").take(90) else t("Calendar event","موعد في التقويم")
      "$time  ·  $title"
    }
    val watch=recorder.optJSONObject("watch")
    val watchSeen=watch?.optLong("receivedAt")?:0L
    val watchText=if(watchSeen>0&&now-watchSeen<120000)t("Watch connected","الساعة متصلة") else t("Watch not recently seen","لا يوجد اتصال حديث بالساعة")
    fun views(large:Boolean,medium:Boolean):RemoteViews {
     val v=RemoteViews(context.packageName,R.layout.nexus_widget)
     v.setInt(android.R.id.background,"setLayoutDirection",if(ar)View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR)
     fun text(id:Int,value:String){v.setTextViewText(id,value)}
     text(R.id.widget_date,date.format(DateTimeFormatter.ofPattern("EEEE, d MMM",locale)))
     text(R.id.widget_status,status);text(R.id.widget_device,t("Phone","الهاتف")+" · "+watchText)
     val action=when(state.action){"pause"->t("Pause 15 min","إيقاف ١٥ دقيقة");"start"->if(config.optBoolean("enabled"))t("Resume","استئناف") else t("Start recording","بدء التسجيل");"settings"->t("Settings","الإعدادات");else->t("Open recorder","فتح المسجل")}
     text(R.id.widget_primary,action);text(R.id.widget_stop,t("Stop","إيقاف"));text(R.id.widget_ask,t("Ask Nexus  ↗","اسأل نيكسس  ↗"));text(R.id.widget_memory,t("Memory","الذاكرة"))
     text(R.id.widget_memory_status,memoryText);text(R.id.widget_agenda_label,t("UP NEXT","المواعيد القادمة"));text(R.id.widget_agenda,agendaText)
     text(R.id.widget_memories,if(memory==null)"—" else memory.optInt("savedMemories").toString());text(R.id.widget_memories_label,t("memories saved","ذكريات محفوظة"))
     text(R.id.widget_queue,if(memory==null)"—" else memory.optInt("pendingConversations").toString());text(R.id.widget_queue_label,t("awaiting analysis","بانتظار التحليل"))
     text(R.id.widget_recordings,t("Conversations & PDFs  ↗","المحادثات وملفات PDF  ↗"))
     val timeFormat=DateTimeFormatter.ofPattern("HH:mm",locale)
     text(R.id.widget_footer,t("Status ","الحالة ")+date.format(timeFormat)+" · "+if(today==null)t("tap to sync","اضغط للمزامنة") else t("synced ","مزامنة ")+Instant.ofEpochMilli(store.cacheUpdated("/product/today")).atZone(zone).format(timeFormat))
     v.setViewVisibility(R.id.widget_details,if(large)View.VISIBLE else View.GONE)
     v.setViewVisibility(R.id.widget_metrics,if(medium)View.VISIBLE else View.GONE)
     v.setViewVisibility(R.id.widget_device,if(medium)View.VISIBLE else View.GONE)
     v.setViewVisibility(R.id.widget_stop,if(config.optBoolean("enabled")&&signedIn)View.VISIBLE else View.GONE)
     v.setOnClickPendingIntent(R.id.widget_brand,open(context,"today"))
     v.setOnClickPendingIntent(R.id.widget_primary,if(state.action in listOf("start","pause"))command(context,state.action) else open(context,state.action))
     v.setOnClickPendingIntent(R.id.widget_stop,command(context,"stop"));v.setOnClickPendingIntent(R.id.widget_ask,open(context,"ask"));v.setOnClickPendingIntent(R.id.widget_memory,open(context,"memory"))
     v.setOnClickPendingIntent(R.id.widget_agenda,open(context,"agenda"));v.setOnClickPendingIntent(R.id.widget_recordings,open(context,"conversations"));v.setOnClickPendingIntent(R.id.widget_memory_status,open(context,"memory"));v.setOnClickPendingIntent(R.id.widget_footer,command(context,"refresh"))
     return v
    }
    for(id in ids){
     val remote=if(Build.VERSION.SDK_INT>=31)RemoteViews(mapOf(SizeF(220f,280f) to views(false,false),SizeF(260f,360f) to views(false,true),SizeF(260f,500f) to views(true,true))) else {
      val h=manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,500);views(h>=500,h>=360)
     }
     manager.updateAppWidget(id,remote)
    }
   }finally{store.close()}
  }
 }
}
class NexusWidgetAction:BroadcastReceiver(){
 override fun onReceive(context:Context,intent:Intent){
  when(intent.action){
   "com.nexus_life_ai.widget.start"->runCatching{NexusRecorderService.start(context)}.onFailure{NexusRecorderService.notifyResume(context)}
   "com.nexus_life_ai.widget.pause"->NexusRecorderService.pause(context,15)
   "com.nexus_life_ai.widget.stop"->NexusRecorderService.stop(context)
   "com.nexus_life_ai.widget.refresh"->NexusCompanionWorker.enqueue(context)
  }
  NexusWidget.updateNow(context)
 }
}
