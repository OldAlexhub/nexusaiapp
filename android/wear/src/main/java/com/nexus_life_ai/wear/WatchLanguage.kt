package com.nexus_life_ai.wear

import android.content.Context
import org.json.JSONObject
import java.util.Locale

object WatchLanguage {
 fun language(context:Context):String = runCatching { JSONObject(WatchVault.get(context,"intelligence")?:"{}").optString("language",Locale.getDefault().toLanguageTag()) }.getOrDefault(Locale.getDefault().toLanguageTag())
 fun arabic(context:Context)=language(context).startsWith("ar")
 fun text(context:Context,en:String,ar:String)=if(arabic(context))ar else en
 fun status(context:Context,value:String)=if(!arabic(context))value else when(value){
  "Off"->"متوقف"
  "Hearing you"->"أسمعك"
  "Listening"->"جارٍ الاستماع"
  "Paused"->"متوقف مؤقتاً"
  "Starting…"->"جارٍ البدء…"
  "Waiting"->"في الانتظار"
  "Microphone permission needed"->"يلزم إذن الميكروفون"
  "Turned off in the phone app"->"تم إيقافه من الهاتف"
  "Waiting for quiet hours from phone"->"بانتظار إعدادات الهدوء من الهاتف"
  "Quiet hours"->"ساعات الهدوء"
  "Paused on the watch"->"متوقف مؤقتاً على الساعة"
  "Waiting for the phone app"->"بانتظار تطبيق الهاتف"
  "Phone recorder is off"->"تسجيل الهاتف متوقف"
  "Phone recorder is paused"->"تسجيل الهاتف متوقف مؤقتاً"
  "Paused for spoken answer"->"متوقف أثناء الإجابة الصوتية"
  "Phone is playing audio"->"الهاتف يشغّل صوتاً"
  "Phone microphone has clear coverage"->"ميكروفون الهاتف يلتقط الصوت بوضوح"
  "Watch battery below 15%"->"بطارية الساعة أقل من ١٥٪"
  "Watch storage full until the phone collects clips"->"مساحة الساعة ممتلئة؛ بانتظار نقل التسجيلات للهاتف"
  "Saved on watch. Waiting for phone."->"محفوظ على الساعة. بانتظار الهاتف."
  "Queued for your phone"->"في قائمة الانتظار للهاتف"
  "Saved offline. Will retry."->"محفوظ دون اتصال. ستتم إعادة المحاولة."
  "Voice input unavailable on this watch"->"الإدخال الصوتي غير متاح على هذه الساعة"
  else->value
 }
}
