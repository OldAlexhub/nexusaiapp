package com.nexus_life_ai

import org.json.JSONArray
import org.json.JSONObject

/** Treat output as untrusted proposals, never executable operations. */
class ChatResponseAccumulator(private val onDelta:(String)->Unit) {
 companion object { val allowedTools=setOf("create_memory","propose_task","schedule_reminder","complete_task","save_project_session") }
 private val text=StringBuilder()
 private var completed=false
 private val calls=JSONArray()
 fun accept(event:JSONObject) {
  when(event.optString("type")) {
   "response.output_text.delta" -> {val delta=event.getString("delta");require(text.length+delta.length<=100000){"Response exceeded the local size limit"};text.append(delta);onDelta(delta)}
   "response.completed" -> {
    val output=event.optJSONObject("response")?.optJSONArray("output")?:JSONArray()
    for(i in 0 until output.length()) {
     val item=output.getJSONObject(i)
     if(item.optString("type")=="function_call") {
      val name=item.getString("name").removePrefix("nexus.");val namespace=item.optString("namespace")
      require((namespace.isEmpty() || namespace=="nexus") && allowedTools.contains(name)){"Unsupported action proposal"}
      val args=item.getString("arguments");require(args.length<=20000 && calls.length()<8){"Too many proposed changes"}
      calls.put(JSONObject().put("tool",name).put("parameters",JSONObject(args)))
     }
    }
    completed=true
   }
   "response.failed","response.incomplete","error" -> throw IllegalStateException("ChatGPT did not complete this response. Check account access or usage limits and retry.")
  }
 }
 fun finish():JSONObject {
  check(completed){"Connection ended before ChatGPT completed the response. Partial text was not saved as a completed answer."}
  return JSONObject().put("text",text.toString()).put("toolCalls",calls).put("provider","chatgpt_android").put("completed",true)
 }
}
