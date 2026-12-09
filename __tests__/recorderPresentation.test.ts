import { recorderPresentation } from '../src/recorderPresentation';
import type { RecorderStatus } from '../src/recorder';

const status = (patch: Partial<RecorderStatus> = {}): RecorderStatus => ({
  permitted: true,
  running: true,
  recording: true,
  config: { enabled: true, pausedUntil: 0 } as RecorderStatus['config'],
  quietHours: { configured: true, active: false, start: '22:00', end: '07:00', timezone: 'America/New_York' },
  live: null, liveSupported: false, queue: {} as RecorderStatus['queue'], watch: null,
  ...patch,
});

it('never labels the background service listening while quiet hours block capture', () => {
  expect(recorderPresentation(status({ quietHours: { ...status().quietHours!, active: true } })).state).toBe('quiet');
  expect(recorderPresentation(status({ quietHours: { ...status().quietHours!, active: true } })).action).toBeNull();
  expect(recorderPresentation(status({ quietHours: undefined })).state).toBe('schedule');
});

it('keeps quiet hours ahead of the manual resume action', () => {
  const paused = status({ config: { ...status().config, pausedUntil: 2000 }, quietHours: { ...status().quietHours!, active: true } });
  expect(recorderPresentation(paused, 1000)).toEqual({ state: 'quiet', action: null });
});

it('requires actual microphone capture before showing listening', () => {
  expect(recorderPresentation(status()).state).toBe('listening');
  expect(recorderPresentation(status({ recording: false })).state).toBe('starting');
  expect(recorderPresentation(status({ silenced: true })).state).toBe('busy');
  expect(recorderPresentation(status({ running: false }))).toEqual({ state: 'resume', action: 'start' });
});

it('offers start immediately when off and permissions when revoked', () => {
  expect(recorderPresentation(status({ config: { ...status().config, enabled: false } }))).toEqual({ state: 'off', action: 'start' });
  expect(recorderPresentation(status({ permitted: false }))).toEqual({ state: 'permission', action: 'start' });
});

it('offers resume during a manual pause and pause after it expires', () => {
  const paused = status({ config: { ...status().config, pausedUntil: 2000 } });
  expect(recorderPresentation(paused, 1000)).toEqual({ state: 'paused', action: 'resume' });
  expect(recorderPresentation(paused, 2000)).toEqual({ state: 'listening', action: 'pause' });
  expect(recorderPresentation(null)).toEqual({ state: 'loading', action: null });
});
