package com.nexus_life_ai

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.work.*
import com.facebook.react.bridge.Arguments
import com.facebook.react.interfaces.TaskInterface
import com.facebook.react.jstasks.*
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import org.json.JSONObject

/** Bounded background work, scheduled by Android; never records or listens. */
class NexusCompanionWorker(context:Context,params:WorkerParameters):Worker(context,params) {
 override fun doWork():Result {
  val store=NexusStore(applicationContext)
  if(store.secureGet("nexus_session")==null)return Result.success()
  val prefs=store.cacheGet("/settings")?.let{runCatching{JSONObject(it).optJSONObject("preferences")}.getOrNull()}
  if(prefs?.optBoolean("backgroundCompanion",true)==false)return Result.success()
  val main=Handler(Looper.getMainLooper());val ready=CountDownLatch(1);val done=CountDownLatch(1)
  val started=AtomicReference<TaskInterface<Void>>()
  val host=(applicationContext as MainApplication).reactHost
  var taskContext:HeadlessJsTaskContext?=null
  var taskId=-1
  val listener=object:HeadlessJsTaskEventListener {
   override fun onHeadlessJsTaskStart(id:Int){}
   override fun onHeadlessJsTaskFinish(id:Int){if(id==taskId)done.countDown()}
  }
  return try {
   main.post{try{started.set(host.start())}catch(_:Exception){}finally{ready.countDown()}}
   if(!ready.await(30,TimeUnit.SECONDS))return Result.retry()
   val loading=started.get()?:return Result.retry()
   if(!loading.waitForCompletion(60,TimeUnit.SECONDS)||loading.isFaulted())return Result.retry()
   val context=host.currentReactContext?:return Result.retry()
   main.post{
    taskContext=HeadlessJsTaskContext.getInstance(context)
    taskContext!!.addTaskEventListener(listener)
    val payload=Arguments.createMap()
    taskId=taskContext!!.startTask(HeadlessJsTaskConfig("NexusCompanionTask",payload,450000L,true))
   }
   if(done.await(460,TimeUnit.SECONDS))Result.success()else Result.retry()
  }catch(e:Exception){Result.retry()}finally{main.post{taskContext?.removeTaskEventListener(listener)}}
 }
 companion object {
  fun enqueue(context:Context){WorkManager.getInstance(context).enqueueUniqueWork("nexus-watch-request",ExistingWorkPolicy.KEEP,OneTimeWorkRequestBuilder<NexusCompanionWorker>().setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build())}
  fun schedule(context:Context){WorkManager.getInstance(context).enqueueUniquePeriodicWork("nexus-companion",ExistingPeriodicWorkPolicy.KEEP,PeriodicWorkRequestBuilder<NexusCompanionWorker>(15,TimeUnit.MINUTES).setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).setRequiresBatteryNotLow(true).build()).setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS).build())}
 }
}
