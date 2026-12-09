jest.mock('../src/native', () => ({
  Native: { recorderStart: jest.fn(), recorderStatus: jest.fn(), recorderPause: jest.fn(), recorderStop: jest.fn() },
  nativeEvents: null,
}));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-navigation/bottom-tabs', () => ({ BottomTabBarHeightContext: require('react').createContext(undefined) }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { PermissionsAndroid, Platform } from 'react-native';
import { Native } from '../src/native';
import { RecorderControl } from '../src/RecorderControl';
import { useRecorder, type RecorderStatus } from '../src/recorder';

const fixture = (enabled = false): RecorderStatus => ({
  permitted: true, running: enabled, recording: enabled,
  config: { enabled, pausedUntil: 0 } as RecorderStatus['config'],
  quietHours: { configured: true, active: false, start: '22:00', end: '07:00', timezone: 'America/New_York' },
  queue: { todaySpeechMs: 0 } as RecorderStatus['queue'], watch: null, live: null, liveSupported: false,
});
let view: TestRenderer.ReactTestRenderer;
beforeEach(() => {
  jest.clearAllMocks();
  jest.replaceProperty(Platform, 'OS', 'android');
  useRecorder.setState({ status: fixture(), controlBusy: false });
  jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({ 'android.permission.RECORD_AUDIO': 'granted' } as any);
  (Native.recorderStatus as jest.Mock).mockResolvedValue(JSON.stringify(fixture(true)));
});
afterEach(() => { if (view) act(() => view.unmount()); jest.restoreAllMocks(); });
const buttons = () => view.root.findAll(n => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function', { deep: false });
const mount = async () => { await act(async () => { view = TestRenderer.create(<RecorderControl />); }); };

it('starts from the visible primary button and prevents duplicate taps', async () => {
  await mount();
  const primary = buttons()[0];
  await act(async () => { await Promise.all([primary.props.onPress(), primary.props.onPress()]); });
  expect(PermissionsAndroid.requestMultiple).toHaveBeenCalledTimes(1);
  expect(Native.recorderStart).toHaveBeenCalledTimes(1);
  expect(useRecorder.getState().controlBusy).toBe(false);
  expect(JSON.stringify(view.toJSON())).toContain('Listening, with you.');
});

it('does not start capture if microphone permission is declined', async () => {
  (PermissionsAndroid.requestMultiple as jest.Mock).mockResolvedValue({ 'android.permission.RECORD_AUDIO': 'denied' });
  await mount();
  await act(async () => { await buttons()[0].props.onPress(); });
  expect(Native.recorderStart).not.toHaveBeenCalled();
  expect(useRecorder.getState().controlBusy).toBe(false);
  expect(JSON.stringify(view.toJSON())).toContain('Microphone access is off');
});

it('pauses for fifteen minutes from the primary button', async () => {
  useRecorder.setState({ status: fixture(true) });
  await mount();
  await act(async () => { await buttons()[0].props.onPress(); });
  expect(Native.recorderPause).toHaveBeenCalledWith(15);
  expect(Native.recorderStart).not.toHaveBeenCalled();
});

it('keeps stop immediately available during quiet hours without a resume override', async () => {
  const quiet = fixture(true);
  quiet.quietHours!.active = true;
  useRecorder.setState({ status: quiet });
  await mount();
  const controls = buttons();
  expect(controls).toHaveLength(1);
  expect(controls[0].props.accessibilityLabel).toBe('Stop recording');
  await act(async () => { await controls[0].props.onPress(); });
  expect(Native.recorderStop).toHaveBeenCalledTimes(1);
  expect(Native.recorderStart).not.toHaveBeenCalled();
});
