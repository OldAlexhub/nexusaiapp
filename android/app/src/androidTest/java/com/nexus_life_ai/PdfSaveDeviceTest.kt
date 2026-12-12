package com.nexus_life_ai

import android.content.Intent
import android.os.Build
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.lang.reflect.Proxy
import java.net.ServerSocket
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/** Opt-in emulator UI check. Uses only a loopback fixture, then restores the preview session. */
@RunWith(AndroidJUnit4::class)
class PdfSaveDeviceTest {
 @Test fun pdfDownloadUsesTheSystemSavePicker(){
  assumeTrue(InstrumentationRegistry.getArguments().getString("pdfSaveUi")=="true")
  assumeTrue(BuildConfig.DEBUG && (Build.MODEL.contains("sdk") || Build.FINGERPRINT.contains("generic")))
  val instrumentation=InstrumentationRegistry.getInstrumentation()
  val context=instrumentation.targetContext
  val activity=instrumentation.startActivitySync(Intent(context,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  val host=(context.applicationContext as MainApplication).reactHost
  val deadline=System.currentTimeMillis()+30000
  while(host.currentReactContext?.hasActiveReactInstance()!=true&&System.currentTimeMillis()<deadline)Thread.sleep(100)
  val react=host.currentReactContext as ReactApplicationContext
  Thread.sleep(1500) // Allow the isolated preview's startup session to finish restoring.
  val native=NexusModule(react)
  val done=CountDownLatch(1);val outcome=AtomicReference<Any?>()
  val promise=Proxy.newProxyInstance(Promise::class.java.classLoader,arrayOf(Promise::class.java)){_,method,args->
   when(method.name){"resolve"->{outcome.set(args?.get(0));done.countDown()};"reject"->{outcome.set("rejected: "+args?.getOrNull(1));done.countDown()}}
   null
  } as Promise
  NexusStore(context).use { store ->
   val original=store.secureGet("nexus_session")
   ServerSocket(0,1,java.net.InetAddress.getByName("127.0.0.1")).use { server ->
    server.soTimeout=30000
    val worker=Thread{
     server.accept().use { socket ->
      val input=socket.getInputStream().bufferedReader();while(input.readLine()?.isNotEmpty()==true){}
      val fixture="%PDF-1.4\n% Nexus synthetic download fixture\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n".toByteArray()
      socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename=\"nexus-widget-qa.pdf\"\r\nContent-Length: ${fixture.size}\r\nConnection: close\r\n\r\n").toByteArray()+fixture)
     }
    }.apply{start()}
    try {
     store.secureSet("nexus_session",JSONObject().put("baseUrl","http://127.0.0.1:${server.localPort}").put("token","local-fixture-only").toString())
     native.saveConversationPdf("00000000-0000-4000-8000-000000000001",promise)
     worker.join(30000)
     store.secureSet("nexus_session",original)
     assertTrue("Choose Downloads and Save in the emulator",done.await(90,TimeUnit.SECONDS))
     assertEquals(true,outcome.get())
    }finally{store.secureSet("nexus_session",original)}
   }
  }
 }
}
