package com.nexus_life_ai

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.util.Log
import com.nimbusds.jwt.SignedJWT
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.crypto.RSASSAVerifier
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import org.json.JSONObject
import org.json.JSONArray
import java.net.URL
import java.net.HttpURLConnection
import java.net.URLEncoder
import java.io.IOException
import java.net.SocketTimeoutException
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.CancellationException

/** Public documented SIWC flow. OAuth tokens never cross the React Native bridge or reach Nexus. */
class ChatGptSession(private val context:Context,private val store:NexusStore) {
 private val signingIn=AtomicBoolean(false)
 @Volatile private var callback:OAuthLoopback?=null
 private val signInCancelled=AtomicBoolean(false)
 @Volatile private var inference:HttpURLConnection?=null
 private val random=SecureRandom()
 private fun randomValue(size:Int=32):String {val b=ByteArray(size);random.nextBytes(b);return Base64.encodeToString(b,Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)}
 private fun form(values:Map<String,String>)=values.entries.joinToString("&"){URLEncoder.encode(it.key,"UTF-8")+"="+URLEncoder.encode(it.value,"UTF-8")}
 private fun accounts():JSONObject=JSONObject(store.secureGet("chatgpt_accounts")?:"{}")
 private fun hostId():String {val existing=store.secureGet("chatgpt_host");if(existing!=null)return existing;val id="urn:uuid:"+UUID.randomUUID();store.secureSet("chatgpt_host",id);return id}
 private fun request(url:String,body:String?=null,bearer:String?=null):JSONObject {
  // Only safe reads retry. Authorization codes and rotating refresh tokens are single-use.
  for(attempt in 0..2){try{return requestOnce(url,body,bearer)}catch(e:IOException){if(body!=null||attempt==2)throw e;Thread.sleep(250L*(attempt+1))}}
  error("Unreachable request state")
 }
 private fun requestOnce(url:String,body:String?=null,bearer:String?=null):JSONObject {
  require(url.startsWith("https://auth.openai.com/")||url.startsWith("https://api.openai.com/v1/"))
  val c=URL(url).openConnection() as HttpURLConnection;c.connectTimeout=20000;c.readTimeout=30000;c.instanceFollowRedirects=false;c.setRequestProperty("Accept","application/json")
  if(bearer!=null)c.setRequestProperty("Authorization","Bearer $bearer")
  try{if(body!=null){c.requestMethod="POST";c.doOutput=true;c.setRequestProperty("Content-Type","application/x-www-form-urlencoded");c.outputStream.use{it.write(body.toByteArray(Charsets.UTF_8))}}
   val code=c.responseCode
   if(code !in 200..299){if(code==401||code==400)throw SecurityException("ChatGPT authorization needs to be renewed");if(code==429)throw IllegalStateException("ChatGPT usage limit reached. Manage usage in ChatGPT settings.");throw IllegalStateException("ChatGPT is unavailable (HTTP $code)")}
   val text=c.inputStream.bufferedReader().use{it.readText()};return if(text.isBlank())JSONObject()else JSONObject(text)
  }finally{c.disconnect()}
 }
 private fun discovery():JSONObject {val d=request("https://auth.openai.com/.well-known/openid-configuration");require(d.getString("issuer")=="https://auth.openai.com");require(d.getString("jwks_uri").startsWith("https://auth.openai.com/"));return d}
 fun list():JSONObject {val all=accounts();val result=JSONArray();val active=store.secureGet("chatgpt_active");for(id in all.keys()){val a=all.getJSONObject(id);result.put(JSONObject().put("clientId",id).put("email",a.optString("email")).put("subject",a.getString("subject")).put("active",id==active).put("authorized",a.has("access_token")&&a.optString("scope").split(" ").contains("chatgpt.tokens.use.direct")))};return JSONObject().put("accounts",result).put("hostId",hostId()).put("hardwareValidated",false)}
 @Synchronized fun select(id:String):JSONObject {require(accounts().has(id)){"Unknown account"};store.secureSet("chatgpt_active",id);return list()}
 fun cancel(){if(signingIn.get())signInCancelled.set(true);callback?.close();inference?.disconnect()}
 private fun checkSignIn(){if(signInCancelled.get())throw CancellationException("ChatGPT sign-in was cancelled. Your saved account has not been removed.")}
 fun authorize(selectedClient:String?):JSONObject {
  check(signingIn.compareAndSet(false,true)){"Sign-in is already in progress"}
  signInCancelled.set(false)
  var phase="preparing"
  try{
   val all=accounts();val previous=selectedClient?.let{all.optJSONObject(it)}
   require(selectedClient==null||previous!=null){"Choose a saved ChatGPT account or connect again"}
   val pending=store.secureGet("chatgpt_pending_registration")?.let{JSONObject(it).optString("client_id")}
   val clientId=previous?.getString("client_id")?:pending?.takeIf{it.isNotBlank()}?:"dynamic_agent_client"
   // Fetch identity-verification metadata before redeeming a single-use code.
   val d=discovery();var keys=JWKSet.parse(request(d.getString("jwks_uri")).toString());checkSignIn()
   val state=randomValue();val nonce=randomValue();val verifier=randomValue(48)
   val challenge=Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()),Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
   val listener=OAuthLoopback(state);callback=listener;checkSignIn()
   val redirect=listener.redirectUri
   val parameters=mutableMapOf("client_id" to clientId,"ext_agent_host_id" to hostId(),"response_type" to "code","redirect_uri" to redirect,"scope" to "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct","resource" to "https://api.openai.com/v1","state" to state,"nonce" to nonce,"code_challenge_method" to "S256","code_challenge" to challenge)
   if(clientId=="dynamic_agent_client")parameters["agent_name_hint"]="Nexus Life AI"
   if(previous!=null){if(previous.has("id_token"))parameters["id_token_hint"]=previous.getString("id_token");if(previous.optString("email").isNotBlank())parameters["login_hint"]=previous.getString("email")}
   val authorization="https://auth.openai.com/api/accounts/authorize?"+form(parameters)
   phase="browser_return"
   Handler(Looper.getMainLooper()).post{if(!signInCancelled.get())runCatching{context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(authorization)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))}.onFailure{signInCancelled.set(true);listener.close()}}
   val result=listener.awaitCallback();listener.close();callback=null;checkSignIn()
   if(result.error!=null)throw SecurityException("ChatGPT authorization was declined. Your saved account has not been removed.")
   val issued=result.clientId?:if(clientId!="dynamic_agent_client")clientId else throw SecurityException("Registration did not return a client ID")
   require(issued!="dynamic_agent_client"&&issued.isNotBlank());if(clientId!="dynamic_agent_client")require(issued==clientId){"Registration mismatch"}
   val code=result.code?:throw SecurityException("Authorization code is missing")
   // This is registration continuity only, never an active/verified account or an OAuth code.
   if(previous==null)store.secureSet("chatgpt_pending_registration",JSONObject().put("client_id",issued).toString())
   phase="code_exchange"
   val tokens=request("https://auth.openai.com/api/accounts/oauth/token",form(mapOf("grant_type" to "authorization_code","client_id" to issued,"code" to code,"code_verifier" to verifier,"redirect_uri" to redirect,"resource" to "https://api.openai.com/v1")))
   checkSignIn();phase="identity_validation"
   val idToken=tokens.getString("id_token");val jwt=SignedJWT.parse(idToken);require(jwt.header.algorithm==JWSAlgorithm.RS256){"Unsupported ID token signing algorithm"}
   if(keys.getKeyByKeyId(jwt.header.keyID)==null)keys=JWKSet.parse(request(d.getString("jwks_uri")).toString())
   val key=keys.getKeyByKeyId(jwt.header.keyID) as? RSAKey?:throw SecurityException("Unknown OpenAI signing key")
   require(jwt.verify(RSASSAVerifier(key.toRSAPublicKey()))){"ID token signature did not validate"}
   val claims=jwt.jwtClaimsSet;val now=System.currentTimeMillis();require(claims.issuer=="https://auth.openai.com"&&claims.audience.contains(issued)&&claims.expirationTime!=null&&claims.expirationTime.time>now-5000&&claims.issueTime!=null&&claims.issueTime.time<now+5000&&claims.getStringClaim("nonce")==nonce&&!claims.subject.isNullOrBlank()){"ID token validation failed"}
   if(claims.audience.size>1)require(claims.getStringClaim("azp")==issued){"ID token authorized party did not match"}
   if(previous!=null)require(previous.getString("subject")==claims.subject){"The selected account does not match the authorization"}
   val saved=JSONObject(tokens.toString()).put("client_id",issued).put("subject",claims.subject).put("email",claims.getStringClaim("email")?:"").put("expires_at",now+tokens.getLong("expires_in")*1000)
   checkSignIn();phase="saving"
   synchronized(this){val latest=accounts();latest.put(issued,saved);store.secureSet("chatgpt_accounts",latest.toString());store.secureSet("chatgpt_active",issued);if(previous==null)store.secureSet("chatgpt_pending_registration",null)}
   return list()
  }catch(e:IOException){
   // Record phase/type only. Never log callback URLs, codes, token bodies or account details.
   Log.w("NexusAuth","Sign-in interrupted: phase=$phase type=${e.javaClass.simpleName}")
   if(phase=="browser_return"&&e is SocketTimeoutException)throw IllegalStateException("ChatGPT sign-in timed out. Tap Continue with ChatGPT to try again. Your saved account is unchanged.")
   throw IllegalStateException(if(phase=="code_exchange"||phase=="identity_validation")"ChatGPT approval was received, but the secure connection was interrupted. Tap Continue with ChatGPT again; your existing account is unchanged." else "Nexus could not finish connecting to ChatGPT. Check the phone's connection and tap Continue with ChatGPT again. Your saved account is unchanged.")
  }finally{callback?.close();callback=null;signingIn.set(false)}
 }
 @Synchronized private fun access():String {
  val all=accounts();val id=store.secureGet("chatgpt_active")?:throw SecurityException("Connect ChatGPT in Settings first");val a=all.getJSONObject(id)
  require(a.optString("scope").split(" ").contains("chatgpt.tokens.use.direct")){"ChatGPT plan usage was not authorized"}
  if(a.optLong("expires_at")<System.currentTimeMillis()+60000){
   val refresh=a.optString("refresh_token");require(refresh.isNotBlank()){"Sign in again to renew ChatGPT"}
   val tokens=request("https://auth.openai.com/api/accounts/oauth/token",form(mapOf("grant_type" to "refresh_token","client_id" to id,"refresh_token" to refresh,"resource" to "https://api.openai.com/v1")))
   for(k in tokens.keys())a.put(k,tokens.get(k));a.put("expires_at",System.currentTimeMillis()+tokens.getLong("expires_in")*1000);all.put(id,a);store.secureSet("chatgpt_accounts",all.toString())
  }
  require(a.optString("scope").split(" ").contains("chatgpt.tokens.use.direct"));return a.getString("access_token")
 }
 fun models():JSONObject=request("https://api.openai.com/v1/models",bearer=access())
 @Synchronized fun disconnect(id:String):JSONObject {
  inference?.disconnect();val all=accounts();val a=all.optJSONObject(id)?:return list();var revoked=false
  if(a.has("refresh_token")){try{val endpoint=discovery().getString("revocation_endpoint");request(endpoint,form(mapOf("token" to a.getString("refresh_token"),"token_type_hint" to "refresh_token","client_id" to id)));revoked=true}catch(_:Exception){}}
  for(k in listOf("access_token","refresh_token","id_token","expires_at","scope"))a.remove(k)
  all.put(id,a);store.secureSet("chatgpt_accounts",all.toString());if(store.secureGet("chatgpt_active")==id)store.secureSet("chatgpt_active",null)
  return list().put("remoteRevocationConfirmed",revoked)
 }
 fun infer(request:JSONObject,onProgress:(String)->Unit={},onDelta:(String)->Unit):JSONObject {
  val token=access();require(request.getJSONArray("input").toString().length<=240000){"Context is too large. Ask a more focused follow-up."}
  val payload=JSONObject().put("model",request.getString("model")).put("input",request.getJSONArray("input")).put("instructions",request.optString("instructions")).put("store",false).put("stream",true)
  payload.put("include",JSONArray().put("reasoning.encrypted_content"))
  request.optJSONArray("tools")?.let{definitions->for(i in 0 until definitions.length()){val group=definitions.getJSONObject(i);if(group.getString("type")=="web_search")continue;require(group.getString("type")=="namespace"&&group.getString("name")=="nexus");val list=group.getJSONArray("tools");for(j in 0 until list.length())require(ChatResponseAccumulator.allowedTools.contains(list.getJSONObject(j).getString("name")))};payload.put("tools",definitions)}
  val c=URL("https://api.openai.com/v1/responses").openConnection() as HttpURLConnection;inference=c;c.requestMethod="POST";c.connectTimeout=20000;c.readTimeout=90000;c.instanceFollowRedirects=false;c.doOutput=true;c.setRequestProperty("Authorization","Bearer $token");c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("Accept","text/event-stream")
  val accumulator=ChatResponseAccumulator(onDelta)
  try{c.outputStream.use{it.write(payload.toString().toByteArray(Charsets.UTF_8))};if(c.responseCode !in 200..299){if(c.responseCode==429)throw IllegalStateException("ChatGPT plan limit reached. No paid fallback was used.");if(c.responseCode==401)throw SecurityException("ChatGPT authorization expired. Sign in again.");val detail=c.errorStream?.bufferedReader()?.use{it.readText().take(12000)}?:"";if(c.responseCode in listOf(400,403)&&detail.contains("web_search",true)&&(detail.contains("not supported",true)||detail.contains("unsupported",true)||detail.contains("not allowed",true)||detail.contains("disabled",true)))throw IllegalStateException("WEB_SEARCH_UNAVAILABLE: Web search is not available for this model or account.");throw IllegalStateException("ChatGPT request failed (HTTP ${c.responseCode}). Your request is saved. Check account access or choose another model in Settings.")}
   c.inputStream.bufferedReader().use{reader->var event=StringBuilder();while(true){val line=reader.readLine()?:break;if(line.isEmpty()){val value=event.toString();event=StringBuilder();if(value.isBlank()||value=="[DONE]")continue;val parsed=JSONObject(value);if(parsed.optString("type").startsWith("response.web_search_call."))onProgress("Searching the web");if(parsed.optString("type")=="response.function_call_arguments.delta")onProgress("Preparing your saved results");accumulator.accept(parsed)}else if(line.startsWith("data:")){if(event.isNotEmpty())event.append('\n');event.append(line.substring(5).trimStart());require(event.length<=1000000){"Response event exceeded the size limit"}}}}
   return accumulator.finish()
  }finally{c.disconnect();inference=null}
 }
}
