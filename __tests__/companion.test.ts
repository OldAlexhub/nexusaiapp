jest.mock('react-native', () => ({ AppState: { currentState: 'active' } }));
jest.mock('../src/native', () => {
  const values = new Map();
  return {
    Native: {
      uuid: jest.fn(async () => `request-${Math.random()}`),
      chatAccounts: jest.fn(async () =>
        JSON.stringify({ accounts: [{ active: true, authorized: true }] }),
      ),
      chatModels: jest.fn(async () =>
        JSON.stringify({
          models: [{ slug: 'test-model', visibility: 'list' }],
        }),
      ),
      chatInfer: jest.fn(),
    },
    nativeEvents: { addListener: jest.fn(() => ({ remove: jest.fn() })) },
    cached: jest.fn(async (key: string) => values.get(key) ?? null),
    saveCache: jest.fn(async (key: string, value: any) => {
      values.set(key, JSON.parse(JSON.stringify(value)));
    }),
  };
});
jest.mock('../src/services', () => {
  class ApiError extends Error {
    status: number;
    details: any;
    constructor(code: number, message: string, info?: any) {
      super(message);
      this.status = code;
      this.details = info;
    }
  }
  return { request: jest.fn(), read: jest.fn(), ApiError };
});
import { Native, cached, saveCache } from '../src/native';
import { request, read, ApiError } from '../src/services';
import { useApp } from '../src/state';
import {
  sendCompanion,
  processCompanion,
  retryCompanion,
  useCompanion,
  refreshCompanion,
  resumeAfterChatGptSignIn,
  startCompanion,
  newCompanionThread,
} from '../src/companion';
import { companionRetry } from '../src/companionRetry';
import {
  queueMeeting,
  pendingMeetings,
  removeMeeting,
  processMeetingInbox,
} from '../src/meetingInbox';
const requestMock = request as jest.Mock,
  infer = Native.chatInfer as jest.Mock;
beforeEach(async () => {
  await saveCache('companion-outbox', []);
  await saveCache('selected-thread', null);
  await saveCache('meeting-inbox', []);
  await saveCache('/settings', {});
  jest.clearAllMocks();
  (Native.chatAccounts as jest.Mock).mockReset().mockResolvedValue(JSON.stringify({accounts:[{active:true,authorized:true,clientId:"test-account"}]}));
  useApp.setState({
    session: {
      baseUrl: 'https://example.test',
      token: 'synthetic',
      ownerId: 'test-owner',
      name: 'QA',
    },
    language: 'en',
  });
  useCompanion.setState({
    items: [],
    busy: false,
    error: '',
    activeId: '',
    partial: '',
    phase: '',
  });
  infer.mockResolvedValue(
    JSON.stringify({
      text: 'A useful plan',
      toolCalls: [
        {
          tool: 'organize_life',
          parameters: { understood: 'Plan', reply: 'Plan', records: [] },
        },
      ],
      citations: [{ url: 'https://example.org', title: 'Source' }],
      webSearched: true,
    }),
  );
  requestMock.mockImplementation(async (path: string, body: any) => {
    if (path === '/companion/runs') return { id: body.id, status: 'queued' };
    if (path.endsWith('/context'))
      return {
        records: [],
        history: [],
        tools: [{ type: 'namespace', name: 'nexus', tools: [] }],
        instructions: 'Use the owner request',
        now: '2026-11-28T12:00:00Z',
        timezone: 'UTC',
      };
    if (path.endsWith('/finish'))
      return {
        id: path.split('/')[3],
        status: 'completed',
        response: body.text,
        result: {
          changes: [],
          citations: body.citations,
          webSearched: body.webSearched,
        },
      };
    return {};
  });
  (read as jest.Mock).mockResolvedValue({ items: [] });
});
test('Natural requests transfer to the durable Nexus queue without ChatGPT authorization', async () => {
  (Native.chatAccounts as jest.Mock).mockResolvedValueOnce('{"accounts":[]}');
  await sendCompanion('Plan a date night'); await processCompanion();
  expect(infer).not.toHaveBeenCalled(); expect(Native.chatAccounts).not.toHaveBeenCalled();
  expect(requestMock.mock.calls.some(([p]) => p.endsWith('/execute'))).toBe(true);
  expect(await cached('companion-outbox')).toEqual([]);
  expect(useCompanion.getState().items[0].status).toBe('queued');
});
test('A lost enqueue response retains the same request ID and retries safely', async () => {
  const base = requestMock.getMockImplementation()!; let fail = true;
  requestMock.mockImplementation(async (path, body) => {
    if (path.endsWith('/execute') && fail) { fail = false; throw new Error('Connection lost'); }
    return base(path, body);
  });
  const id = await sendCompanion('Remember the pickup'); await processCompanion();
  const pending = (await cached<any[]>('companion-outbox'))!;
  expect(pending[0].id).toBe(id); expect(pending[0].failed).toBe(false);
  await saveCache('companion-outbox', pending.map(p => ({ ...p, retryAt: 0 })));
  await processCompanion(); expect(await cached('companion-outbox')).toEqual([]);
  expect(requestMock.mock.calls.filter(([p]) => p === '/companion/runs').every(([, b]) => b.id === id)).toBe(true);
  expect(infer).not.toHaveBeenCalled();
});
test('Native authorization and completed history load without requesting the model catalog', async () => {
  (read as jest.Mock).mockImplementation(async (path: string) => path === '/ai/provider' ? { ready: true } : { items: [{ id: 'saved', status: 'completed', response: 'Ready' }] });
  await refreshCompanion(); expect(useCompanion.getState().authorized).toBe(true);
  expect(useCompanion.getState().items[0].response).toBe('Ready'); expect(Native.chatModels).not.toHaveBeenCalled();
});
test('Temporary retries are bounded and invalid work requires attention', () => {
  expect(companionRetry(new Error('Connection aborted'), 3, 100).retryAt).toBe(
    900100,
  );
  expect(companionRetry(new Error('Connection aborted'), 4).failed).toBe(true);
  expect(companionRetry(new ApiError(429, 'Usage limit'), 0, 0).retryAt).toBe(
    1800000,
  );
  expect(companionRetry(new ApiError(422, 'Invalid work'), 0).failed).toBe(
    true,
  );
});
test('Automatic import keeps offline text, serializes concurrent wakes and removes only confirmed saves', async () => {
  const shared = await queueMeeting({
    text: 'Meeting result',
    title: 'Team discussion',
  });
  requestMock.mockRejectedValueOnce(new Error('Offline'));
  await expect(processMeetingInbox()).rejects.toThrow('Offline');
  expect((await pendingMeetings())[0].shareId).toBe(shared.shareId);
  requestMock.mockResolvedValue({
    record: { id: 'saved-record' },
    duplicate: true,
  });
  await Promise.all([processMeetingInbox(), processMeetingInbox()]);
  expect(requestMock).toHaveBeenCalledTimes(2);
  expect(await pendingMeetings()).toEqual([]);
  expect(infer).not.toHaveBeenCalled();
});
test('Automatic import respects the preference and rejects an unconfirmed save', async () => {
  await queueMeeting({ text: 'Explicitly shared text' });
  await saveCache('/settings', { preferences: { autoOrganizeImports: false } });
  expect(await processMeetingInbox()).toBe(0);
  expect(requestMock).not.toHaveBeenCalled();
  await saveCache('/settings', {});
  await expect(processMeetingInbox()).rejects.toThrow('waiting to be saved');
  expect(await pendingMeetings()).toHaveLength(1);
});
test('A completed acknowledgement with a lost response does not rerun inference', async () => {
  const id = 'ack-lost';
  await saveCache('companion-outbox', [
    {
      id,
      prompt: 'Saved request',
      job: {
        id,
        lease_token: 'lease',
        lease_until: new Date(Date.now() + 600000).toISOString(),
      },
    },
  ]);
  requestMock.mockImplementation(async (path: string) => {
    if (path === '/companion/runs')
      return { id, status: 'completed', response: 'Saved answer' };
    if (path.endsWith('/result')) throw new ApiError(409, 'Lease expired');
    if (path === `/ai-requests/${id}`) return { id, status: 'completed' };
    throw new Error('Unexpected call');
  });
  await processCompanion();
  expect(await cached('companion-outbox')).toEqual([]);
  expect(infer).not.toHaveBeenCalled();
});
test('Multiple shared meeting results survive offline and acknowledging one never removes another', async () => {
  await saveCache('meeting-inbox', []);
  const [a, b] = await Promise.all([
    queueMeeting({ text: 'First meeting' }),
    queueMeeting({ text: 'Second meeting' }),
  ]);
  expect(await pendingMeetings()).toHaveLength(2);
  expect((await queueMeeting({ text: 'First meeting' })).shareId).toBe(
    a.shareId,
  );
  await removeMeeting(a.shareId);
  expect((await pendingMeetings()).map(v => v.shareId)).toEqual([b.shareId]);
});

describe('Chat threads', () => {
  const hours = (n: number) => new Date(Date.now() - n * 3600000).toISOString();
  const reset = () =>
    useCompanion.setState({ threadId: null, threadDraft: false, threadTitle: '', threads: [], threadsSupported: false, items: [] });
  const runBodies = () => requestMock.mock.calls.filter(([p]) => p === '/companion/runs').map(([, b]) => b);
  beforeEach(reset);
  test('A chat remains selected after hours of inactivity and keeps its history', async () => {
    (read as jest.Mock).mockImplementation(async (path: string) =>
      path === '/ai/provider' ? { ready: true }
        : { thread: { id: 'old-thread', title: 'Yesterday', updated_at: hours(20) }, items: [{ id: 'r1', status: 'completed', created_at: hours(20) }] });
    await refreshCompanion();
    const s = useCompanion.getState();
    expect(s.threadDraft).toBe(false); expect(s.threadId).toBe('old-thread'); expect(s.items.map(r=>r.id)).toEqual(['r1']);
    await sendCompanion('What did we decide today?'); await processCompanion();
    expect(runBodies()[0].threadId).toBe(s.threadId);
    expect(useCompanion.getState().threadTitle).toBe('Yesterday');
  });
  test('A recent chat continues, and a question from another screen starts its own chat', async () => {
    (read as jest.Mock).mockImplementation(async (path: string) =>
      path === '/ai/provider' ? { ready: true }
        : { thread: { id: 'recent', title: 'Planning', updated_at: hours(1) }, items: [{ id: 'r1', status: 'completed', created_at: hours(1) }] });
    await refreshCompanion();
    expect(useCompanion.getState().threadId).toBe('recent');
    await sendCompanion('And the budget?'); await processCompanion();
    expect(runBodies()[0].threadId).toBe('recent');
    await startCompanion('Help me understand this conversation and its follow-ups.', 'record-1'); await processCompanion();
    const topic = runBodies()[1];
    expect(topic.threadId).not.toBe('recent'); expect(topic.threadId).toBe(useCompanion.getState().threadId);
    expect(topic.sourceRecordId).toBe('record-1');
  });
  test('A new chat whose first message is still on the phone stays open when the server has not seen it', async () => {
    useCompanion.setState({ threadsSupported: true });
    const id = await newCompanionThread();
    requestMock.mockRejectedValue(new Error('Offline'));
    await sendCompanion('Remember to call the plumber'); await processCompanion();
    (read as jest.Mock).mockImplementation(async (path: string) => {
      if (path === '/ai/provider') return { ready: true };
      if (path.includes('?thread=')) throw new (ApiError as any)(404, 'Thread not found');
      return { thread: { id: 'other', title: 'Other', updated_at: hours(1) }, items: [] };
    });
    await refreshCompanion();
    expect(useCompanion.getState().threadId).toBe(id);
    expect(useCompanion.getState().items.map(r => r.prompt)).toEqual(['Remember to call the plumber']);
  });
  test('Older servers without threads receive no thread id', async () => {
    (read as jest.Mock).mockImplementation(async (path: string) => path === '/ai/provider' ? { ready: true } : { items: [] });
    await refreshCompanion();
    expect(useCompanion.getState().threadsSupported).toBe(false);
    await sendCompanion('Plan a date night'); await processCompanion();
    expect(runBodies()[0].threadId).toBeUndefined();
  });
});
