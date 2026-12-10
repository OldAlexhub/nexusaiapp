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
  conversation_id?: string | null;
};
export type CompanionThread = {
  id: string;
  title: string;
  updated_at: string;
  messages: number;
  last_status: string | null;
};
type Pending = {
  id: string;
  prompt: string;
  sourceRecordId?: string;
  threadId?: string;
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
  // The chat being shown. A draft chat exists only on this phone until its first message.
  threadId: string | null;
  threadDraft: boolean;
  threadTitle: string;
  threads: CompanionThread[];
  threadsSupported: boolean;
}>(() => ({
  threadId: null,
  threadDraft: false,
  threadTitle: '',
  threads: [],
  threadsSupported: false,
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
// A chat left quiet this long is finished; opening the app starts a new one.
const FRESH_CHAT_MS = 3 * 60 * 60 * 1000;
const waitingStatus = (status: string) => ['queued', 'processing', 'waiting'].includes(status);
let threadsAt = 0;
export async function refreshThreads() {
  threadsAt = Date.now();
  try {
    const list = await request<{ items: CompanionThread[] }>('/assistant/threads?limit=60');
    useCompanion.setState({ threads: list.items ?? [], threadsSupported: true });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) useCompanion.setState({ threadsSupported: false });
  }
}
export async function newCompanionThread() {
  const id = await Native.uuid();
  useCompanion.setState({ threadId: id, threadDraft: true, threadTitle: '', items: [], error: '' });
  return id;
}
export async function openCompanionThread(id: string) {
  const known = useCompanion.getState().threads.find(t => t.id === id);
  useCompanion.setState({ threadId: id, threadDraft: false, threadTitle: known?.title ?? '', items: [], loaded: false });
  await refreshCompanion();
}
export async function archiveCompanionThread(id: string) {
  await request(`/assistant/threads/${id}`, undefined, 'DELETE');
  if (useCompanion.getState().threadId === id) await newCompanionThread();
  await refreshThreads();
}
export async function renameCompanionThread(id: string, title: string) {
  await request(`/assistant/threads/${id}`, { title }, 'PUT');
  if (useCompanion.getState().threadId === id) useCompanion.setState({ threadTitle: title });
  await refreshThreads();
}
// When the app returns after a long quiet spell, the next refresh picks a fresh chat.
export function freshenCompanion() {
  const s = useCompanion.getState();
  if (!s.threadsSupported || s.threadDraft || !s.threadId) return;
  const last = Math.max(0, ...s.items.map(r => Date.parse(r.created_at) || 0));
  if (s.items.some(r => waitingStatus(r.status)) || Date.now() - last < FRESH_CHAT_MS) return;
  useCompanion.setState({ threadId: null, threadTitle: '' });
}
// Starts a new chat for a topic opened from elsewhere in the app.
export async function startCompanion(prompt: string, sourceRecordId?: string) {
  if (useCompanion.getState().threadsSupported) await newCompanionThread();
  return sendCompanion(prompt, sourceRecordId);
}
export async function refreshCompanion() {
  try {
    const provider = await read('/ai/provider');
    useCompanion.setState({ authorized: provider.ready === true });
    let { threadId, threadDraft } = useCompanion.getState();
    const started = threadId;
    let history: { items: CompanionRun[]; thread?: any } = { items: [], thread: null };
    if (!threadDraft) {
      try {
        history = await read(`/companion/runs${threadId ? `?thread=${threadId}` : ''}`);
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404 && threadId)) throw e;
        const thread = threadId;
        // A new chat whose first message is still on this phone stays open.
        if (((await cached<Pending[]>('companion-outbox')) ?? []).some(p => p.threadId === thread))
          history = { items: [], thread: null };
        else {
          // The chat no longer exists: show the latest one instead.
          threadId = null;
          history = await read('/companion/runs');
        }
      }
    }
    const supported = threadDraft || 'thread' in history;
    if (supported && !threadId) {
      const latest = history.thread;
      const fresh = latest && (Date.now() - Date.parse(latest.updated_at) < FRESH_CHAT_MS ||
        history.items.some(r => waitingStatus(r.status)));
      if (fresh) threadId = latest.id;
      else {
        threadId = await Native.uuid();
        threadDraft = true;
        history = { items: [], thread: null };
      }
    }
    if (supported && Date.now() - threadsAt > 30000) void refreshThreads();
    const pending = ((await cached<Pending[]>('companion-outbox')) ?? []).filter(
      p => !supported || !p.threadId || p.threadId === threadId,
    );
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
    // The owner switched chats while this was loading.
    if (useCompanion.getState().threadId !== started) return;
    useCompanion.setState(s => ({ items, loaded: true, error: '',
      threadId, threadDraft, threadsSupported: supported || s.threadsSupported,
      threadTitle: history.thread?.title ?? (threadDraft ? '' : s.threadTitle),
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
  const { threadId, threadsSupported } = useCompanion.getState();
  const threadIdForRun = threadsSupported && threadId ? threadId : undefined;
  await changeQueue(q => [...q, { id, prompt: text, sourceRecordId, threadId: threadIdForRun }]);
  useCompanion.setState(s => ({
    draft: '',
    sourceId: undefined,
    error: '',
    threadDraft: false,
    threadTitle: s.threadTitle || text.replace(/\s+/g, ' ').slice(0, 60),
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
            threadId: run.conversation_id ?? undefined,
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
    ...(p.threadId ? { threadId: p.threadId } : {}),
  });
  if (!['completed', 'undone'].includes(run.status))
    await request(`/companion/runs/${p.id}/execute`, { retry: true });
  // The durable server queue now owns this request, including retries after shutdown.
  await changeQueue(q => q.filter(v => v.id !== p.id));
  if (p.threadId) void refreshThreads();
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
