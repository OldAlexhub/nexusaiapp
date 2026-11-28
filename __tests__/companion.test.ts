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
import { inferCompanion } from '../src/inference';
import { request, read, ApiError } from '../src/services';
import { useApp } from '../src/state';
import {
  sendCompanion,
  processCompanion,
  retryCompanion,
  useCompanion,
  refreshCompanion,
  resumeAfterChatGptSignIn,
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
  await saveCache('meeting-inbox', []);
  await saveCache('/settings', {});
  jest.clearAllMocks();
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
test('A natural request selects the account model, enables research and saves the result without module selectors', async () => {
  await sendCompanion('Plan a date night');
  await processCompanion();
  expect(infer).toHaveBeenCalledTimes(1);
  const call = JSON.parse(infer.mock.calls[0][0]);
  expect(call.model).toBe('test-model');
  expect(call.tools).toContainEqual({ type: 'web_search' });
  expect(useCompanion.getState().items[0].status).toBe('completed');
  expect(await cached('companion-outbox')).toEqual([]);
  expect(
    requestMock.mock.calls.find(([p]) => p.endsWith('/finish'))[1].webSearched,
  ).toBe(true);
});
test('A lost save response retries the persisted output without another ChatGPT request', async () => {
  const base = requestMock.getMockImplementation()!;
  let fail = true;
  requestMock.mockImplementation(async (path, body) => {
    if (path.endsWith('/finish') && fail) {
      fail = false;
      throw new Error('Connection lost');
    }
    return base(path, body);
  });
  await sendCompanion('Remember the pickup');
  await processCompanion();
  expect((await cached<any[]>('companion-outbox'))?.[0].finished.text).toBe(
    'A useful plan',
  );
  const pending = (await cached<any[]>('companion-outbox'))!;
  expect(pending[0].failed).toBe(false);
  expect(pending[0].retryAt).toBeGreaterThan(Date.now());
  await processCompanion();
  expect(infer).toHaveBeenCalledTimes(1);
  await saveCache(
    'companion-outbox',
    pending.map(p => ({ ...p, retryAt: 0 })),
  );
  await processCompanion();
  expect(infer).toHaveBeenCalledTimes(1);
  expect(useCompanion.getState().items[0].status).toBe('completed');
});
test('Invalid structured work is repaired once with current context before any result is treated as saved', async () => {
  const base = requestMock.getMockImplementation()!;
  let invalid = true;
  requestMock.mockImplementation(async (path, body) => {
    if (path.endsWith('/finish') && invalid) {
      invalid = false;
      throw new ApiError(422, 'Invalid input', [
        { path: ['data', 'minutes'], message: 'Required' },
      ]);
    }
    return base(path, body);
  });
  await sendCompanion('Teach me probability');
  await processCompanion();
  expect(infer).toHaveBeenCalledTimes(2);
  expect(JSON.parse(infer.mock.calls[1][0]).instructions).toContain(
    'Nexus rejected the prior batch',
  );
  expect(useCompanion.getState().items[0].status).toBe('completed');
});
test('An unsupported search tool is disclosed and never presented as successful research', async () => {
  infer
    .mockRejectedValueOnce(new Error('WEB_SEARCH_UNAVAILABLE: unavailable'))
    .mockResolvedValueOnce(
      JSON.stringify({
        text: 'Live search is unavailable; here is an unverified draft.',
        toolCalls: [],
        webSearched: false,
        citations: [],
      }),
    );
  await sendCompanion('Research venues');
  await processCompanion();
  expect(
    JSON.parse(infer.mock.calls[1][0]).tools.some(
      (t: any) => t.type === 'web_search',
    ),
  ).toBe(false);
  const saved = requestMock.mock.calls.find(([p]) => p.endsWith('/finish'))[1];
  expect(saved.webSearched).toBe(false);
  expect(saved.text).toContain('unverified');
});
test('Requests survive missing ChatGPT authorization and remain visible for continuation', async () => {
  (Native.chatAccounts as jest.Mock).mockResolvedValueOnce(
    JSON.stringify({ accounts: [] }),
  );
  await sendCompanion('Prepare my meeting');
  await processCompanion();
  await refreshCompanion();
  expect(infer).not.toHaveBeenCalled();
  expect((await cached<any[]>('companion-outbox'))?.[0].prompt).toBe(
    'Prepare my meeting',
  );
  expect(useCompanion.getState().items[0].status).toBe('failed');
  await resumeAfterChatGptSignIn();
  expect(infer).toHaveBeenCalledTimes(1);
  expect(await cached('companion-outbox')).toEqual([]);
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
test('Companion gathers saved context using matched call IDs before producing a save', async () => {
  const output = [
    { type: 'reasoning', encrypted_content: 'synthetic' },
    {
      type: 'function_call',
      name: 'consult_nexus',
      call_id: 'call-1',
      arguments: '{"kind":"learning"}',
    },
  ];
  infer
    .mockResolvedValueOnce(
      JSON.stringify({
        text: '',
        output,
        toolCalls: [
          {
            tool: 'consult_nexus',
            callId: 'call-1',
            parameters: { kind: 'learning' },
          },
        ],
        citations: [
          {
            url: 'https://example.org/a',
            title: 'Source',
            start_index: 0,
            end_index: 1,
          },
        ],
        webSearched: true,
      }),
    )
    .mockResolvedValueOnce(
      JSON.stringify({
        text: 'Continue this lesson',
        toolCalls: [],
        citations: [],
        webSearched: false,
      }),
    );
  requestMock.mockResolvedValue({
    records: [{ title: 'Actual saved lesson' }],
  });
  const answer = await inferCompanion(
    'test',
    [],
    [],
    'Gather context',
    'run-1',
    () => {},
  );
  expect(requestMock).toHaveBeenCalledWith('/companion/runs/run-1/consult', {
    kind: 'learning',
  });
  const second = JSON.parse(infer.mock.calls[1][0]);
  expect(second.input).toContainEqual({
    type: 'function_call_output',
    call_id: 'call-1',
    output: JSON.stringify({ records: [{ title: 'Actual saved lesson' }] }),
  });
  expect(answer.webSearched).toBe(true);
  expect(answer.citations[0].start_index).toBeUndefined();
});
test('A mixed gather and write answer makes no changes', async () => {
  infer.mockResolvedValueOnce(
    JSON.stringify({
      output: [],
      toolCalls: [
        { tool: 'consult_nexus', callId: 'x', parameters: { kind: 'family' } },
        { tool: 'organize_life', parameters: { records: [] } },
      ],
    }),
  );
  await expect(
    inferCompanion('test', [], [], '', 'run', () => {}),
  ).rejects.toThrow('Gather context');
  expect(requestMock).not.toHaveBeenCalled();
});
