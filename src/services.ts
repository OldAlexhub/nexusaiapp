import { Native, cached, saveCache } from './native';
import {checkPrivacyRevision,privacyGeneration,cacheReadIfCurrent} from './privacyCache';
import { useApp, type Session } from './state';
import {
  recordInput,
  type LifeRecord,
  type RecordInput,
} from '../shared/core/index';
export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: any) {
    super(message);
  }
}
let reconnecting: Promise<Session> | null = null;
export function reconnectPersonal() {
  if (!reconnecting)
    reconnecting = Native.connectPersonal(null)
      .then(raw => {
        const session = JSON.parse(raw);
        useApp.getState().set({ session });
        return session as Session;
      })
      .finally(() => {
        reconnecting = null;
      });
  return reconnecting;
}
export async function request<T = any>(
  path: string,
  body?: unknown,
  method?: string,
  session?: Session,
  retried = false,
): Promise<T> {
  const auth = session ?? useApp.getState().session;
  if (!auth) throw new ApiError(401, 'Connect to Nexus first');
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), 20000);
  try {
    const r = await fetch(`${auth.baseUrl}/api${path}`, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      signal: control.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Nexus-Client': 'android',
        ...(auth.token ? { Authorization: `Bearer ${auth.token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const value = await r
      .json()
      .catch(() => ({
        message:
          r.status === 404
            ? 'This feature needs the matching Nexus server update. Your saved information is retained.'
            : 'Nexus returned an unexpected response. Please retry.',
      }));
    if (r.status === 401 && auth.token && !session && !retried) {
      const renewed = await reconnectPersonal().catch(e => {
        throw new ApiError(
          401,
          e.message || 'Reconnect your personal phone from Nexus Settings.',
        );
      });
      return request<T>(path, body, method, renewed, true);
    }
    if (!r.ok)
      throw new ApiError(
        r.status,
        value.message ?? 'Request failed',
        value.details,
      );
    useApp.getState().set({ offline: false });
    const current=await checkPrivacyRevision(r.headers?.get?.('X-Nexus-Privacy-Revision')??null);
    if(!current&&body===undefined&&(!method||method==='GET')){
      if(!retried)return request<T>(path,body,method,session,true);
      throw new ApiError(409,'Your private information changed. Refresh this view.');
    }
    if(method==='DELETE')await Native.clearReadCache();
    return value;
  } catch (e) {
    if (!(e instanceof ApiError)) useApp.getState().set({ offline: true });
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
export async function read<T = any>(path: string, privacyRetry=false): Promise<T> {
  try {
    const generation=privacyGeneration();
    const data = await request<T>(path);
    if(generation!==privacyGeneration()){
      if(!privacyRetry)return read<T>(path,true);
      throw new ApiError(409,'Your private information changed. Refresh this view.');
    }
    const stored=await cacheReadIfCurrent(path,data,generation);
    if(!stored)throw new ApiError(409,'Your private information changed. Refresh this view.');
    return overlayPending(path, data);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const value = await cached<T>(path);
    if (value !== null) return overlayPending(path, value);
    if (path.startsWith('/records?'))
      return overlayPending(path, { items: [], nextOffset: null } as T);
    throw new Error(
      'Nexus is unavailable and this view has not been cached yet.',
    );
  }
}
async function overlayPending<T>(path: string, data: T): Promise<T> {
  if (!path.startsWith('/records')) return data;
  const queue = JSON.parse(await Native.pending());
  if (!queue.length) return data;
  const rows: any[] = [];
  for (const queued of queue) {
    const op = queued.operation;
    if (!op.record?.id) continue;
    const row = await cached<any>(`pending-record:${op.record.id}`);
    if (row) rows.push({ ...row, pending: true, syncStatus: queued.status });
  }
  if (!Array.isArray((data as any)?.items))
    return (rows.find(r => path === `/records/${r.id}`) ?? data) as T;
  const value = (key: string) =>
    decodeURIComponent(new RegExp(`[?&]${key}=([^&]*)`).exec(path)?.[1] ?? '');
  const items = [...(data as any).items];
  for (const row of rows) {
    const index = items.findIndex((r: any) => r.id === row.id);
    if (index >= 0) items.splice(index, 1);
    if (value('offset') && value('offset') !== '0' && index < 0) continue;
    if (
      (value('module') && row.module !== value('module')) ||
      (value('kind') && row.kind !== value('kind'))
    )
      continue;
    if (
      value('q') &&
      !`${row.title} ${row.content}`
        .toLowerCase()
        .includes(value('q').toLowerCase())
    )
      continue;
    items.unshift(row);
  }
  return { ...data, items };
}
export async function refreshPending() {
  const pending = JSON.parse(await Native.pending());
  const imports = (await cached<any[]>('pendingImports')) ?? [];
  useApp
    .getState()
    .set({ pending: pending.length + imports.length });
  return pending;
}
let syncing: Promise<void> | null = null;
export function synchronize() {
  if (syncing) return syncing;
  syncing = (async () => {
    const pending = await refreshPending();
    const operations = pending
      .filter((p: any) => p.status === 'pending')
      .map((p: any) => p.operation)
      .slice(0, 100);
    if (operations.length) {
      const result = await request('/sync', { operations });
      for (const r of result.results)
        await Native.pendingResult(r.operationId, r.status, JSON.stringify(r));
    }
    const imports = (await cached<any[]>('pendingImports')) ?? [];
    const remaining = [];
    for (const imported of imports) {
      try {
        await request('/imports/transcript', imported);
      } catch {
        remaining.push(imported);
      }
    }
    await saveCache('pendingImports', remaining);
    const settings = await request('/settings');
    await saveCache('/settings', settings);
    useApp.getState().set({
      language: settings.preferences.language,
      theme: settings.preferences.theme,
    });
    const plan = await request('/notifications/plan');
    await saveCache('notification_plan', plan);
    await Native.scheduleNotifications(JSON.stringify(plan));
    await refreshPending();
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}
export async function saveRecord(input: RecordInput, existing?: LifeRecord) {
  const parsed = recordInput.parse(input);
  const id = existing?.id ?? (await Native.uuid());
  const operationId = await Native.uuid();
  const record = { ...input, id };
  const operation = {
    operationId,
    action: existing ? 'update' : 'create',
    recordId: existing?.id,
    version: existing?.version,
    record,
  };
  await Native.enqueue(JSON.stringify(operation));
  // Pending content is durable before attempting any network call.
  const optimistic = {
    ...existing,
    ...parsed,
    id,
    owner_id: useApp.getState().session?.ownerId,
    created_at: existing?.created_at ?? new Date().toISOString(),
    updated_at: new Date().toISOString(),
    version: existing?.version ?? 1,
    pending: true,
  };
  await saveCache(`pending-record:${id}`, optimistic);
  await refreshPending();
  void synchronize().catch(() => {});
  return optimistic;
}
export async function importTranscript(value: any) {
  try {
    return await request('/imports/transcript', value);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const pending = (await cached<any[]>('pendingImports')) ?? [];
    if (!pending.some(x => x.text === value.text)) pending.push(value);
    await saveCache('pendingImports', pending);
    return { pending: true };
  }
}
