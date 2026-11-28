package com.nexus_life_ai

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.UUID

/** A personal installation proves possession of a non-exportable Android Keystore key. */
class PersonalDevice(private val context:Context,private val store:NexusStore) {
 companion object { const val SERVER="https://nexuslife.server.oldalexhub.com" }
 private class RequestFailure(val status:Int,message:String):Exception(message)
 private fun post(base:String,path:String,value:JSONObject,token:String?=null):JSONObject {
  val connection=URL(base+"/api"+path).openConnection() as HttpURLConnection
  connection.requestMethod="POST";connection.connectTimeout=15000;connection.readTimeout=20000;connection.instanceFollowRedirects=false;connection.doOutput=true
  connection.setRequestProperty("Content-Type","application/json");connection.setRequestProperty("X-Nexus-Client","android")
  if(!token.isNullOrBlank())connection.setRequestProperty("Authorization","Bearer $token")
  try {
   connection.outputStream.use{it.write(value.toString().toByteArray(Charsets.UTF_8))}
   val code=connection.responseCode
   val text=(if(code in 200..299)connection.inputStream else connection.errorStream)?.bufferedReader()?.use{it.readText()}?:"{}"
   val result=try{JSONObject(text)}catch(_:Exception){JSONObject()}
   if(code !in 200..299)throw RequestFailure(code,result.optString("message","Nexus is unavailable. Please try again."))
   return result
  }finally{connection.disconnect()}
 }
 @Synchronized fun connect(pairToken:String?=null):String {
  val previous=store.secureGet("nexus_session")?.let{JSONObject(it)}
  val base=if(BuildConfig.DEBUG)previous?.optString("baseUrl",SERVER)?:SERVER else SERVER
  val keys=KeyStore.getInstance("AndroidKeyStore").apply{load(null)}
  var id=store.secureGet("personal_device_id")?:UUID.randomUUID().toString().also{store.secureSet("personal_device_id",it)}
  fun ensureKey(deviceId:String){val alias="nexus-personal-$deviceId";if(!keys.containsAlias(alias)){
   val generator=KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC,"AndroidKeyStore")
   generator.initialize(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY).setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1")).setDigests(KeyProperties.DIGEST_SHA256).build());generator.generateKeyPair()
  }}
  ensureKey(id)
  fun identity()=JSONObject().put("id",id).put("name","Mohamed's phone").put("publicKey",Base64.encodeToString(keys.getCertificate("nexus-personal-$id").publicKey.encoded,Base64.NO_WRAP))
  if(previous!=null&&pairToken.isNullOrBlank())try{post(base,"/devices/register",identity(),previous.getString("token"))}catch(error:RequestFailure){if(error.status!=401&&error.status!=409)throw error}
  fun renew():JSONObject {
   val challenge=post(base,"/auth/device/challenge",JSONObject().put("deviceId",id))
   val message="nexus-life:device-login:$id:${challenge.getString("id")}:${challenge.getString("nonce")}"
   val signer=Signature.getInstance("SHA256withECDSA");signer.initSign(keys.getKey("nexus-personal-$id",null) as java.security.PrivateKey);signer.update(message.toByteArray(Charsets.UTF_8))
   return post(base,"/auth/device/verify",JSONObject().put("deviceId",id).put("challengeId",challenge.getString("id")).put("signature",Base64.encodeToString(signer.sign(),Base64.NO_WRAP)))
  }
  val response=try{renew()}catch(error:RequestFailure){
   if(error.status!=401)throw error
   val ticket=pairToken?.takeIf{it.isNotBlank()}?:BuildConfig.PERSONAL_DEVICE_TOKEN
   check(ticket.isNotBlank()){ "Open a phone pairing link from your Nexus dashboard to reconnect this installation." }
   if(!pairToken.isNullOrBlank()){id=UUID.randomUUID().toString();store.secureSet("personal_device_id",id);ensureKey(id)}
   post(base,"/auth/device/enroll",identity().put("token",ticket))
  }
  val user=response.getJSONObject("user")
  if(previous!=null&&previous.optString("ownerId")!=user.getString("id")){store.ensureSynced();throw IllegalStateException("This pairing link belongs to a different personal space.")}
  val session=JSONObject().put("baseUrl",base).put("token",response.getString("token")).put("ownerId",user.getString("id")).put("name",user.getString("display_name")).put("expiresAt",response.getString("expiresAt")).toString()
  store.secureSet("nexus_session",session);NexusNotifications.enqueueSync(context);return session
 }
}
