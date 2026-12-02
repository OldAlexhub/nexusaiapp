jest.mock('react-native', () => ({ AppState: { currentState: 'active' } }));
jest.mock('../src/native', () => ({
  Native: { glassesSession: jest.fn(), captureStandbyStatus: jest.fn(), captureAutomatic: jest.fn() },
  cached: jest.fn(),
}));
jest.mock('../src/services', () => ({ request: jest.fn() }));
jest.mock('../src/state', () => ({ useApp: { getState: () => ({ session: {ownerId:'fixture'} }) } }));
jest.mock('../src/captureBridge', () => ({ startCaptureBridge: jest.fn(), stopCaptureBridge: jest.fn(),
  useCapture: { getState: () => ({enabled:false}), setState: jest.fn() } }));
import { AppState } from 'react-native';
import { Native, cached } from '../src/native';
import { request } from '../src/services';
import { ensureGlassesSession, setGlassesStandby } from '../src/glassesAutomation';
import { startCaptureBridge, stopCaptureBridge } from '../src/captureBridge';
let clock = Date.now();
beforeEach(() => {
  jest.clearAllMocks();
  clock += 60000;
  jest.spyOn(Date, 'now').mockReturnValue(clock);
  AppState.currentState = 'active';
  (cached as jest.Mock).mockResolvedValue({});
  (Native.captureStandbyStatus as jest.Mock).mockResolvedValue(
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
test.each(['background', 'paused', 'unlinked', 'revoked'])(
  'Automatic handoff respects %s',
  async mode => {
    if (mode === 'background') AppState.currentState = 'background';
    if (mode === 'paused')
      (Native.captureStandbyStatus as jest.Mock).mockResolvedValue(
        '{"automatic":false}',
      );
    if (mode === 'unlinked')
      (request as jest.Mock).mockResolvedValue({ items: [] });
    if (mode === 'revoked') (request as jest.Mock).mockResolvedValue({items:[{revoked_at:'now',expires_at:new Date(clock+60000).toISOString()}]});
    await ensureGlassesSession();
    expect(Native.glassesSession).not.toHaveBeenCalled();
    expect(startCaptureBridge).not.toHaveBeenCalled();
  },
);

test('A linked plugin automatically arms the transcription receiver', async () => {
  await ensureGlassesSession();
  expect(startCaptureBridge).toHaveBeenCalledTimes(1);
});
test('Pause persists before closing the receiver and Resume rechecks the link', async () => {
  await setGlassesStandby(false);
  expect(Native.captureAutomatic).toHaveBeenCalledWith(false);
  expect(stopCaptureBridge).toHaveBeenCalled();
  await setGlassesStandby(true);
  expect(Native.captureAutomatic).toHaveBeenCalledWith(true);
  expect(startCaptureBridge).toHaveBeenCalled();
});
test('Concurrent checks start only one receiver', async () => {
  await Promise.all([ensureGlassesSession(), ensureGlassesSession(), ensureGlassesSession()]);
  expect(startCaptureBridge).toHaveBeenCalledTimes(1);
});
