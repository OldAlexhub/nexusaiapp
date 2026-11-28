package com.nexus_life_ai
import org.junit.Test
import org.junit.Assert.*
import org.json.JSONObject
class ChatResponseAccumulatorTest {
 @Test fun textRequiresCompletedEvent() {val output=StringBuilder();val stream=ChatResponseAccumulator{output.append(it)};stream.accept(JSONObject("""{"type":"response.output_text.delta","delta":"Hello"}"""));assertThrows(IllegalStateException::class.java){stream.finish()};stream.accept(JSONObject("""{"type":"response.completed"}"""));assertEquals("Hello",stream.finish().getString("text"));assertEquals("Hello",output.toString())}
 @Test fun failureAfterStreamingIsNotSuccess(){val stream=ChatResponseAccumulator{};stream.accept(JSONObject("""{"type":"response.output_text.delta","delta":"partial"}"""));assertThrows(IllegalStateException::class.java){stream.accept(JSONObject("""{"type":"response.failed"}"""))}}
 @Test fun allowedToolsRemainProposals(){val stream=ChatResponseAccumulator{};stream.accept(JSONObject("""{"type":"response.completed","response":{"output":[{"type":"function_call","namespace":"nexus","name":"create_memory","arguments":"{\"kind\":\"memory\",\"title\":\"A thought\"}"}]}}"""));assertEquals(1,stream.finish().getJSONArray("toolCalls").length())}
 @Test fun unknownToolsAreRejected(){val stream=ChatResponseAccumulator{};assertThrows(IllegalArgumentException::class.java){stream.accept(JSONObject("""{"type":"response.completed","response":{"output":[{"type":"function_call","namespace":"shell","name":"execute","arguments":"{}"}]}}"""))}}
}
