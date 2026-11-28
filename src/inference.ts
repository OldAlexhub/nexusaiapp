import { Native } from './native';
import { request } from './services';

/** Bounded read/gather loop. Mutations are saved only by the final atomic server batch. */
export async function inferCompanion(
  model: string,
  input: any[],
  tools: any[],
  instructions: string,
  id: string,
  phase: (text: string) => void,
) {
  const conversation = [...input];
  let web = true,
    webSearched = false;
  const sources: any[] = [];
  for (let round = 0; round < 5; round++) {
    let answer: any;
    const call = () =>
      Native.chatInfer(
        JSON.stringify({
          model,
          input: conversation,
          tools: web ? [...tools, { type: 'web_search' }] : tools,
          instructions,
        }),
        id,
      );
    try {
      answer = JSON.parse(await call());
    } catch (e: any) {
      if (!web || !e.message?.includes('WEB_SEARCH_UNAVAILABLE')) throw e;
      web = false;
      instructions +=
        '\nLive web search was rejected by this account/model. Disclose that current facts are unverified. Do not claim research succeeded. Offer useful planning from saved information.';
      phase('Web search unavailable · using your saved context');
      answer = JSON.parse(await call());
    }
    webSearched ||= !!answer.webSearched;
    const calls = answer.toolCalls ?? [],
      reads = calls.filter((c: any) => c.tool === 'consult_nexus');
    if (!reads.length)
      return {
        ...answer,
        webSearched,
        citations: [...sources, ...(answer.citations ?? [])],
      };
    if (calls.some((c: any) => c.tool !== 'consult_nexus') || calls.length > 4)
      throw new Error(
        'Gather context before preparing the save. No changes were made; retry your request.',
      );
    if (!answer.output?.length || reads.some((c: any) => !c.callId))
      throw new Error(
        'ChatGPT did not return a complete context request. Your message is saved.',
      );
    for (const c of answer.citations ?? [])
      sources.push({ url: c.url, title: c.title });
    conversation.push(...answer.output);
    for (const call of reads) {
      phase(
        `Gathering ${
          (
            {
              project: 'your project history',
              learning: 'your learning progress',
              family: 'your family history',
              report: 'your actual report figures',
              prayer: 'your prayer timetable',
              reminders: 'your reminders',
            } as any
          )[call.parameters.kind] ?? 'related memories'
        }`,
      );
      let result: any;
      try {
        result = await request(
          `/companion/runs/${id}/consult`,
          call.parameters,
        );
      } catch (e: any) {
        result = { error: e.message, changesMade: false };
      }
      conversation.push({
        type: 'function_call_output',
        call_id: call.callId,
        output: JSON.stringify(result),
      });
    }
  }
  throw new Error(
    'I gathered context but did not finish the answer within this request. Your request is saved; continue with a more focused question.',
  );
}
