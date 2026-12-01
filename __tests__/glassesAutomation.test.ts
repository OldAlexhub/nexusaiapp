jest.mock('react-native', () => ({ AppState: { currentState: 'active' } }));
jest.mock('../src/native', () => ({
  Native: { glassesSession: jest.fn(), glassesSessionStatus: jest.fn() },
  cached: jest.fn(),
}));
jest.mock('../src/services', () => ({ request: jest.fn() }));
import { AppState } from 'react-native';
import { Native, cached } from '../src/native';
import { request } from '../src/services';
import { ensureGlassesSession } from '../src/glassesAutomation';
beforeEach(() => {
  jest.clearAllMocks();
  AppState.currentState = 'active';
  (cached as jest.Mock).mockResolvedValue({});
  (Native.glassesSessionStatus as jest.Mock).mockResolvedValue(
    '{"active":false,"automatic":true}',
  );
  (request as jest.Mock).mockResolvedValue({
    items: [{ expires_at: new Date(Date.now() + 60000).toISOString() }],
  });
});
test('Server inference never starts the obsolete Android ChatGPT handoff', async () => {
  await ensureGlassesSession();
  expect(Native.glassesSession).not.toHaveBeenCalled();
});
test.each(['background', 'paused', 'disabled', 'unlinked', 'already-active'])(
  'Automatic handoff respects %s',
  async mode => {
    if (mode === 'background') AppState.currentState = 'background';
    if (mode === 'paused')
      (Native.glassesSessionStatus as jest.Mock).mockResolvedValue(
        '{"automatic":false}',
      );
    if (mode === 'disabled')
      (cached as jest.Mock).mockResolvedValue({
        preferences: { backgroundCompanion: false },
      });
    if (mode === 'unlinked')
      (request as jest.Mock).mockResolvedValue({ items: [] });
    if (mode === 'already-active')
      (Native.glassesSessionStatus as jest.Mock).mockResolvedValue(
        '{"active":true}',
      );
    await ensureGlassesSession();
    expect(Native.glassesSession).not.toHaveBeenCalled();
  },
);
