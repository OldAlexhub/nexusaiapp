package com.nexus_life_ai.wear

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/** Explicit, on-device playback only. Never start speech when a preview arrives. */
class WatchSpeech(private val context:Context,private val state:(String)->Unit) {
 private val main=Handler(Looper.getMainLooper())
 private var engine:TextToSpeech?=null
 private var focus:AudioFocusRequest?=null
 private var generation=0
 fun stop(){
  generation++;engine?.stop();engine?.shutdown();engine=null
  focus?.let{context.getSystemService(AudioManager::class.java).abandonAudioFocusRequest(it)};focus=null
  WatchRecorderService.setPlayback(context,false);state("")
 }
 fun speak(text:String,language:String){
  stop();val current=generation
  fun fail(){if(current==generation){stop();state(WatchLanguage.text(context,"An offline voice is unavailable. Read the answer here.","الصوت دون اتصال غير متاح. يمكنك قراءة الإجابة هنا."))}}
  state(WatchLanguage.text(context,"Preparing voice…","جارٍ تجهيز الصوت…"))
  engine=TextToSpeech(context){status->main.post{
   if(current!=generation)return@post
   val tts=engine?:return@post
   if(status!=TextToSpeech.SUCCESS){fail();return@post}
   val locale=Locale.forLanguageTag(language)
   val voice=tts.voices?.filter{!it.isNetworkConnectionRequired&&it.locale.language==locale.language&&!(it.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)?:false)}?.maxByOrNull{it.quality}
   if(voice==null||tts.setVoice(voice)==TextToSpeech.ERROR){fail();return@post}
   val attributes=AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
   tts.setAudioAttributes(attributes)
   focus=AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attributes).setOnAudioFocusChangeListener{if(it<0)main.post{if(current==generation)stop()}}.build()
   if(context.getSystemService(AudioManager::class.java).requestAudioFocus(focus!!)!=AudioManager.AUDIOFOCUS_REQUEST_GRANTED){fail();return@post}
   tts.setOnUtteranceProgressListener(object:UtteranceProgressListener(){
    override fun onStart(id:String?){}
    override fun onDone(id:String?){main.post{if(current==generation)stop()}}
    @Deprecated("Platform callback") override fun onError(id:String?){main.post{fail()}}
   })
   WatchRecorderService.setPlayback(context,true)
   val deadline=System.currentTimeMillis()+2500
   fun begin(){
    if(current!=generation)return
    if(WatchRecorderService.instance?.recording==true){if(System.currentTimeMillis()>=deadline)fail()else main.postDelayed({begin()},40);return}
    state(WatchLanguage.text(context,"Reading aloud · watch mic paused","قراءة صوتية · ميكروفون الساعة متوقف"))
    if(tts.speak(text.take(minOf(3900,TextToSpeech.getMaxSpeechInputLength()-1)),TextToSpeech.QUEUE_FLUSH,null,"nexus-watch-answer")==TextToSpeech.ERROR)fail()
   };begin()
  }}
 }
}
