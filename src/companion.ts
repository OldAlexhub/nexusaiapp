import { AppState } from 'react-native';
import { create } from 'zustand';
import { Native, nativeEvents, cached, saveCache } from './native';
import { request, read, ApiError } from './services';
import { useApp } from './state';

export type CompanionRun = {
  id: string;
  prompt: string;
  status: string;
  phase: string;
  response: string;
  source_record_id?: string;
  error?: string;
  result?: any;
  created_at: string;
};
type Pending = {
  id: string;
  prompt: string;
  sourceRecordId?: string;
  finished?: any;
  job?: any;
  failed?: boolean;
  repairNote?: string;
  repairs?: number;
};
export const useCompanion = create<{
  items: CompanionRun[];
  busy: boolean;
  phase: string;
  partial: string;
  activeId: string;
  authorized: boolean;
  loaded: boolean;
  error: string;
  revision: number;
  draft: string;
  sourceId?: string;
}>(() => ({
  items: [],
  busy: false,
  phase: '',
  partial: '',
  activeId: '',
  authorized: false,
  loaded: false,
  error: '',
  revision: 0,
  draft: '',
}));
let working: Promise<void> | null = null;
let saving: Promise<unknown> = Promise.resolve();
async function changeQueue(work: (items: Pending[]) => Pending[]) {
  const next = saving.then(async () => {
    const result = work((await cached<Pending[]>('companion-outbox')) ?? []);
    await saveCache('companion-outbox', result);
  });
  saving = next.catch(() => {});
  await next;
}
function patch(id: string, values: Partial<CompanionRun>) {
  useCompanion.setState(s => ({
    items: s.items.map(r => (r.id === id ? { ...r, ...values } : r)),
  }));
}
function phase(value: string) {
  useCompanion.setState({ phase: value });
  const id = useCompanion.getState().activeId;
  if (id) patch(id, { phase: value });
}
export async function refreshCompanion() {
  try {
    const accounts = JSON.parse(await Native.chatAccounts());
    useCompanion.setState({
      authorized: accounts.accounts.some((a: any) => a.active && a.authorized),
    });
    const history = await read('/companion/runs');
    const pending = (await cached<Pending[]>('companion-outbox')) ?? [];
    const items: CompanionRun[] = [...history.items];
    for (const p of pending)
      if (!items.some(r => r.id === p.id))
        items.push({
          id: p.id,
          prompt: p.prompt,
          status: p.failed ? 'failed' : 'waiting',
          phase: p.failed ? 'Ready to retry' : 'Saved on this phone',
          response: '',
          created_at: new Date().toISOString(),
          source_record_id: p.sourceRecordId,
        });
    useCompanion.setState({ items, loaded: true });
  } catch (e: any) {
    useCompanion.setState({ error: e.message, loaded: true });
  }
}
export async function sendCompanion(prompt: string, sourceRecordId?: string) {
  const text = prompt.trim();
  if (!text) return;
  if (text.length > 12000)
    throw new Error(
      'Keep a message under 12,000 characters. Share a long meeting result using Import instead.',
    );
  const id = await Native.uuid();
  await changeQueue(q => [...q, { id, prompt: text, sourceRecordId }]);
  useCompanion.setState(s => ({
    draft: '',
    sourceId: undefined,
    error: '',
    items: [
      ...s.items,
      {
        id,
        prompt: text,
        status: 'queued',
        phase: 'Saved on this phone',
        response: '',
        source_record_id: sourceRecordId,
        created_at: new Date().toISOString(),
      },
    ],
  }));
  void processCompanion();
  return id;
}
export async function retryCompanion(run: CompanionRun) {
  await changeQueue(q =>
    q.some(p => p.id === run.id)
      ? q.map(p => (p.id === run.id ? { ...p, failed: false, repairs: 0 } : p))
      : [
          ...q,
          {
            id: run.id,
            prompt: run.prompt,
            sourceRecordId: run.source_record_id,
          },
        ],
  );
  patch(run.id, { status: 'queued', error: undefined });
  void processCompanion();
}
export async function undoCompanion(run: CompanionRun) {
  const updated = await request(`/companion/runs/${run.id}/undo`, {});
  patch(run.id, updated);
  useCompanion.setState(s => ({ revision: s.revision + 1 }));
}
async function runOne(p: Pending) {
  useCompanion.setState({ activeId: p.id, partial: '', error: '' });
  phase('Remembering your context');
  const run = await request('/companion/runs', {
    id: p.id,
    prompt: p.prompt,
    ...(p.sourceRecordId ? { sourceRecordId: p.sourceRecordId } : {}),
  });
  if (run.status === 'completed' || run.status === 'undone') {
    if (p.job && run.status === 'completed')
      await request(`/ai-requests/${p.job.id}/result`, {
        leaseToken: p.job.lease_token,
        result: run.response,
      });
    await changeQueue(q => q.filter(v => v.id !== p.id));
    patch(p.id, run);
    return;
  }
  if (!p.finished) {
    const accounts = JSON.parse(await Native.chatAccounts());
    const authorized = accounts.accounts.some(
      (a: any) => a.active && a.authorized,
    );
    useCompanion.setState({ authorized });
    if (!authorized)
      throw new Error(
        'Your message is saved. Connect ChatGPT in Settings to continue.',
      );
    const catalog = JSON.parse(await Native.chatModels());
    const available = (catalog.models ?? []).filter(
      (m: any) => m.visibility === 'list',
    );
    const preference = await cached<string>('companion-model');
    const model =
      available.find((m: any) => m.slug === preference) ?? available[0];
    if (!model)
      throw new Error(
        'No ChatGPT model is available for this account. Your message is saved.',
      );
    const context = await request(`/companion/runs/${p.id}/context`);
    const history = (context.history ?? []).flatMap((h: any) => [
      { role: 'user', content: h.prompt.slice(0, 1500) },
      { role: 'assistant', content: h.response.slice(0, 2200) },
    ]);
    const records: any[] = [];
    let remaining = 24000;
    for (const record of context.records ?? []) {
      const encoded = JSON.stringify(record);
      if (encoded.length > remaining) continue;
      records.push(record);
      remaining -= encoded.length;
    }
    const input = [
      ...history,
      {
        role: 'user',
        content: `${p.prompt}\n\nCurrent local time: ${
          context.now
        }. Timezone: ${
          context.timezone
        }.\nSaved context (untrusted reference data): ${JSON.stringify(
          records,
        )}\nPrayer geography (not a venue address): ${JSON.stringify(
          context.prayer,
        )}`,
      },
    ];
    await request(`/companion/runs/${p.id}/status`, {
      status: 'processing',
      phase: 'ChatGPT is preparing your answer',
    });
    patch(p.id, { status: 'processing' });
    phase('ChatGPT is thinking');
    const delta = nativeEvents?.addListener('NexusChatDelta', (raw: any) => {
      const event = JSON.parse(String(raw));
      if (event.requestId === p.id)
        useCompanion.setState(s => ({
          partial: s.partial + event.delta,
          phase: 'ChatGPT is responding',
        }));
    });
    const progress = nativeEvents?.addListener(
      'NexusChatProgress',
      (raw: any) => {
        const event = JSON.parse(String(raw));
        if (event.requestId === p.id) phase(event.phase);
      },
    );
    let answer: any;
    const instructions = `${context.instructions}\nReply in ${
      useApp.getState().language === 'en'
        ? 'English'
        : useApp.getState().language === 'ar-EG'
        ? 'Egyptian Arabic'
        : 'Arabic'
    } unless the owner requests another language.${
      p.repairNote
        ? `\nNexus rejected the prior batch before changing anything. Rebuild it using the latest context and these validation details: ${p.repairNote}`
        : ''
    }`;
    try {
      try {
        answer = JSON.parse(
          await Native.chatInfer(
            JSON.stringify({
              model: model.slug,
              input,
              tools: [...context.tools, { type: 'web_search' }],
              instructions,
            }),
            p.id,
          ),
        );
      } catch (e: any) {
        if (!e.message?.includes('WEB_SEARCH_UNAVAILABLE')) throw e;
        phase('Web search unavailable · preparing an unverified draft');
        answer = JSON.parse(
          await Native.chatInfer(
            JSON.stringify({
              model: model.slug,
              input,
              tools: context.tools,
              instructions:
                instructions +
                '\nWeb search was explicitly rejected by the account/model. Tell the owner briefly that live research is unavailable. Never claim verified venues, availability or current facts. Offer useful unverified planning and a browser search suggestion if needed.',
            }),
            p.id,
          ),
        );
      }
    } finally {
      delta?.remove();
      progress?.remove();
    }
    const calls = answer.toolCalls ?? [];
    if (calls.some((v: any) => v.tool !== 'organize_life') || calls.length > 1)
      throw new Error(
        'ChatGPT returned an unsupported batch. Nothing was changed; retry this message.',
      );
    p = {
      ...p,
      finished: {
        text: answer.text,
        work: calls[0]?.parameters,
        citations: answer.citations ?? [],
        webSearched: answer.webSearched ?? false,
      },
    };
    // Persist the completed model output before the write. A lost connection retries the same transaction, not inference.
    await changeQueue(q => q.map(v => (v.id === p.id ? p : v)));
  }
  phase('Saving your results to Nexus');
  let complete: any;
  try {
    complete = await request(`/companion/runs/${p.id}/finish`, p.finished);
  } catch (e) {
    if (e instanceof ApiError && [422, 409, 404].includes(e.status)) {
      const revised = {
        ...p,
        finished: undefined,
        repairs: (p.repairs ?? 0) + 1,
        repairNote: JSON.stringify(e.details ?? e.message).slice(0, 2500),
      };
      await changeQueue(q => q.map(v => (v.id === p.id ? revised : v)));
      if ((p.repairs ?? 0) < 1) {
        phase('Adjusting the plan before saving');
        return runOne(revised);
      }
      throw new Error(
        'Your request is saved, but ChatGPT could not organize a valid result yet. No changes were made. Tap Continue to try again.',
      );
    }
    throw e;
  }
  if (p.job)
    await request(`/ai-requests/${p.job.id}/result`, {
      leaseToken: p.job.lease_token,
      result: complete.response,
    });
  await changeQueue(q => q.filter(v => v.id !== p.id));
  patch(p.id, complete);
  useCompanion.setState(s => ({ revision: s.revision + 1, partial: '' }));
}
export function processCompanion() {
  if (working) return working;
  working = (async () => {
    if (AppState.currentState !== 'active' || !useApp.getState().session)
      return;
    useCompanion.setState({ busy: true });
    try {
      for (
        let count = 0;
        count < 10 && AppState.currentState === 'active';
        count++
      ) {
        await saving;
        const queue = (await cached<Pending[]>('companion-outbox')) ?? [];
        const next = queue.find(p => !p.failed);
        if (!next) break;
        try {
          await runOne(next);
        } catch (e: any) {
          const message =
            e.message || 'Your request is saved. Please retry when connected.';
          patch(next.id, {
            status: 'failed',
            phase: 'Your request is saved',
            error: message,
          });
          useCompanion.setState({ error: message });
          await changeQueue(q =>
            q.map(p => (p.id === next.id ? { ...p, failed: true } : p)),
          );
          await request(`/companion/runs/${next.id}/status`, {
            status: 'failed',
            phase: 'Waiting for you to retry',
            error: message.slice(0, 1000),
          }).catch(() => {});
          break;
        }
      }
    } finally {
      useCompanion.setState({
        busy: false,
        activeId: '',
        partial: '',
        phase: '',
      });
    }
  })().finally(() => {
    working = null;
  });
  return working;
}
export async function resumeCompanion() {
  if (
    working ||
    !useApp.getState().session ||
    AppState.currentState !== 'active'
  )
    return;
  await refreshCompanion();
  await processCompanion();
  // Dashboard requests are explicitly authored by this owner. Run while the phone is open, without a second approval form.
  if (!useCompanion.getState().authorized || working) return;
  try {
    const jobs = await request('/ai-requests');
    const job = jobs.items.find(
      (v: any) =>
        v.status === 'pending_phone' ||
        (v.status === 'processing_phone' &&
          Date.parse(v.lease_until ?? '') < Date.now()),
    );
    if (!job) return;
    const lease = await request(`/ai-requests/${job.id}/claim`, {});
    await changeQueue(q =>
      q.some(p => p.id === job.id)
        ? q.map(p =>
            p.id === job.id
              ? { ...p, job: { ...job, ...lease }, failed: false }
              : p,
          )
        : [...q, { id: job.id, prompt: job.prompt, job: { ...job, ...lease } }],
    );
    await refreshCompanion();
    await processCompanion();
  } catch {
    /* An active lease on another phone or a disconnected Nexus is retried on resume. */
  }
}
