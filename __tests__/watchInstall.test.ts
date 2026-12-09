jest.mock('../src/native', () => ({
  Native: { watchInstall: jest.fn() },
  nativeEvents: { addListener: jest.fn() },
}));

import { Native, nativeEvents } from '../src/native';
import { installOnWatch } from '../src/recorder';

beforeEach(() => jest.clearAllMocks());

it('reports pairing before a connection failure and removes the progress listener', async () => {
  const remove = jest.fn();
  let progress: (event: string) => void;
  (nativeEvents!.addListener as jest.Mock).mockImplementation((_, listener) => {
    progress = listener;
    return { remove };
  });
  (Native.watchInstall as jest.Mock).mockImplementation(async () => {
    progress(JSON.stringify({ phase: 'paired' }));
    progress('invalid event');
    progress(JSON.stringify({ phase: 'connecting' }));
    throw new Error('Connection port not found');
  });
  const onStep = jest.fn();
  await expect(installOnWatch('123456', '192.168.1.20:37123', onStep))
    .rejects.toThrow('Connection port not found');
  expect(onStep.mock.calls).toEqual([[{ phase: 'paired' }], [{ phase: 'connecting' }]]);
  expect(remove).toHaveBeenCalledTimes(1);
});

it('can retry without a code using the separate connection port', async () => {
  const remove = jest.fn();
  (nativeEvents!.addListener as jest.Mock).mockReturnValue({ remove });
  const result = { installed: true, versionName: '1.9.3', wirelessDebuggingOff: false, needsWatchSetup: false };
  (Native.watchInstall as jest.Mock).mockResolvedValue(JSON.stringify(result));
  await expect(installOnWatch('', '192.168.1.20:41234', jest.fn())).resolves.toEqual(result);
  expect(Native.watchInstall).toHaveBeenCalledWith('', '192.168.1.20:41234');
  expect(remove).toHaveBeenCalledTimes(1);
});

it('retries saved pairing with automatic discovery and reports its progress', async () => {
  const remove = jest.fn();
  let progress: (event: string) => void;
  (nativeEvents!.addListener as jest.Mock).mockImplementation((_, listener) => {
    progress = listener;
    return { remove };
  });
  const result = { installed: true, versionName: '1.9.4', wirelessDebuggingOff: false, needsWatchSetup: false };
  (Native.watchInstall as jest.Mock).mockImplementation(async () => {
    progress(JSON.stringify({ phase: 'locating', percent: 12 }));
    return JSON.stringify(result);
  });
  const onStep = jest.fn();
  await expect(installOnWatch('', '', onStep)).resolves.toEqual(result);
  expect(Native.watchInstall).toHaveBeenCalledWith('', '');
  expect(onStep).toHaveBeenCalledWith({ phase: 'locating', percent: 12 });
  expect(remove).toHaveBeenCalledTimes(1);
});
