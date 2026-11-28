package com.nexus_life_ai

import org.json.JSONArray
import org.json.JSONObject

/** Only completed, bounded output can be submitted to Nexus for validation. */
class ChatResponseAccumulator(private val onDelta:(String)->Unit) {
 companion object { val allowedTools=setOf("create_memory","propose_task","schedule_reminder","complete_task","save_project_session","organize_life","consult_nexus") }
 private val text=StringBuilder()
 private var completed=false
 private val calls=JSONArray()
 private val citations=JSONArray()
 private var webSearched=false
 private var continuation=JSONArray()
 fun accept(event:JSONObject) {
  when(event.optString("type")) {
   "response.output_text.delta" -> {val delta=event.getString("delta");require(text.length+delta.length<=100000){"Response exceeded the local size limit"};text.append(delta);onDelta(delta)}
   "response.completed" -> {
    val output=event.optJSONObject("response")?.optJSONArray("output")?:JSONArray()
    require(output.toString().length<=240000){"Response context exceeded the local continuation limit"};continuation=output
    var textOffset=0
    for(i in 0 until output.length()) {
     val item=output.getJSONObject(i)
     if(item.optString("type")=="web_search_call"&&item.optString("status")=="completed")webSearched=true
     if(item.optString("type")=="message") {
      val blocks=item.optJSONArray("content")?:JSONArray()
      for(b in 0 until blocks.length()) {
       val block=blocks.getJSONObject(b);if(block.optString("type")!="output_text")continue
       val annotations=block.optJSONArray("annotations")?:JSONArray()
       for(a in 0 until annotations.length()) {
        val citation=annotations.getJSONObject(a);val url=citation.optString("url")
        if(citation.optString("type")=="url_citation"&&(url.startsWith("https://")||url.startsWith("http://"))&&citations.length()<80)
         citations.put(JSONObject().put("url",url).put("title",citation.optString("title").take(500)).put("start_index",textOffset+citation.optInt("start_index",0)).put("end_index",textOffset+citation.optInt("end_index",0)))
       }
       textOffset+=block.optString("text").length
      }
     }
     if(item.optString("type")=="function_call") {
      val name=item.getString("name").removePrefix("nexus.");val namespace=item.optString("namespace")
      require((namespace.isEmpty() || namespace=="nexus") && allowedTools.contains(name)){"Unsupported action proposal"}
      val args=item.getString("arguments");require(args.length<=(if(name=="organize_life")150000 else 20000) && calls.length()<8){"Too many proposed changes"}
      calls.put(JSONObject().put("tool",name).put("parameters",JSONObject(args)).put("callId",item.optString("call_id")))
     }
    }
    completed=true
   }
   "response.failed","response.incomplete","error" -> throw IllegalStateException("ChatGPT did not complete this response. Check account access or usage limits and retry.")
  }
 }
 fun finish():JSONObject {
  check(completed){"Connection ended before ChatGPT completed the response. Partial text was not saved as a completed answer."}
  return JSONObject().put("text",text.toString()).put("toolCalls",calls).put("citations",citations).put("webSearched",webSearched).put("output",continuation).put("provider","chatgpt_android").put("completed",true)
 }
}
