import { AppState } from 'react-native';
import { create } from 'zustand';
import { Native, cached, saveCache } from './native';
import { request, read, ApiError } from './services';
import { useApp } from './state';
import { companionRetry } from './companionRetry';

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
  attempts?: number;
  retryAt?: number;
  pauseReason?: string;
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
    const provider = await read('/ai/provider');
    useCompanion.setState({ authorized: provider.ready === true });
    const history = await read('/companion/runs');
    const pending = (await cached<Pending[]>('companion-outbox')) ?? [];
    const items: CompanionRun[] = [...history.items];
    for (const p of pending)
      if (!items.some(r => r.id === p.id))
        items.push({
          id: p.id,
          prompt: p.prompt,
          status: p.failed ? 'failed' : 'waiting',
          phase: p.failed
            ? 'Needs your attention'
            : p.retryAt
            ? 'Saved · retrying automatically'
            : 'Saved on this phone',
          response: '',
          created_at: new Date().toISOString(),
          source_record_id: p.sourceRecordId,
        });
    useCompanion.setState(s => ({ items, loaded: true, error: '',
      revision: s.revision + (items.some(r => ['completed', 'undone'].includes(r.status) &&
        s.items.find(old => old.id === r.id)?.status !== r.status) ? 1 : 0),
    }));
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
      ? q.map(p =>
          p.id === run.id
            ? {
                ...p,
                failed: false,
                repairs: 0,
                attempts: 0,
                retryAt: 0,
                pauseReason: undefined,
              }
            : p,
        )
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
  phase('Sending to Nexus');
  const run = await request('/companion/runs', {
    id: p.id, prompt: p.prompt,
    ...(p.sourceRecordId ? { sourceRecordId: p.sourceRecordId } : {}),
  });
  if (!['completed', 'undone'].includes(run.status))
    await request(`/companion/runs/${p.id}/execute`, { retry: true });
  // The durable server queue now owns this request, including retries after shutdown.
  await changeQueue(q => q.filter(v => v.id !== p.id));
  patch(p.id, { ...run, phase: ['completed', 'undone'].includes(run.status) ? run.phase : 'Nexus LLM is preparing your answer' });
  useCompanion.setState(s => ({ revision: s.revision + 1 }));
}
export function processCompanion(background = false) {
  if (working) return working;
  working = (async () => {
    if (
      (!background && AppState.currentState !== 'active') ||
      !useApp.getState().session
    )
      return;
    useCompanion.setState({ busy: true });
    try {
      for (
        let count = 0;
        count < (background ? 1 : 10) &&
        (background || AppState.currentState === 'active');
        count++
      ) {
        await saving;
        const queue = (await cached<Pending[]>('companion-outbox')) ?? [];
        const next = queue.find(
          p => !p.failed && (!p.retryAt || p.retryAt <= Date.now()),
        );
        if (!next) break;
        try {
          await runOne(next);
        } catch (e: any) {
          const message =
            e.message || 'Your request is saved. Please retry when connected.';
          const recovery = companionRetry(e, next.attempts ?? 0);
          patch(next.id, {
            status: recovery.failed ? 'failed' : 'waiting',
            phase: recovery.phase,
            error: recovery.failed ? message : undefined,
          });
          useCompanion.setState({ error: recovery.failed ? message : '' });
          await changeQueue(q =>
            q.map(p => (p.id === next.id ? { ...p, ...recovery } : p)),
          );
          await request(`/companion/runs/${next.id}/status`, {
            status: recovery.failed ? 'failed' : 'waiting',
            phase: recovery.phase,
            error: recovery.failed ? message.slice(0, 1000) : undefined,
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
export async function resumeCompanion(background = false) {
  if (
    working ||
    !useApp.getState().session ||
    (!background && AppState.currentState !== 'active')
  )
    return;
  await refreshCompanion();
  const hadWork = ((await cached<Pending[]>('companion-outbox')) ?? []).some(
    p => !p.failed && (!p.retryAt || p.retryAt <= Date.now()),
  );
  await processCompanion(background);
  if (background && hadWork) return;
  await request('/companion/daily', {}).catch(() => {});
}

export async function resumeAfterChatGptSignIn() {
  await changeQueue(q =>
    q.map(p =>
      p.pauseReason === 'authorization'
        ? {
            ...p,
            failed: false,
            retryAt: 0,
            attempts: 0,
            pauseReason: undefined,
          }
        : p,
    ),
  );
  await resumeCompanion();
}
