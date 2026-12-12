import { PermissionsAndroid, Platform, type Permission } from 'react-native';
import { create } from 'zustand';
import { Native, nativeEvents } from './native';

export type RecorderConfig = {
  enabled: boolean;
  classification: 'personal' | 'family' | 'professional';
  keepSilence: boolean;
  liveDraft: boolean;
  liveLanguages: string;
  wifiOnly: boolean;
  localKeepDays: number;
  micSource: 'voice_recognition' | 'mic' | 'unprocessed' | 'camcorder';
  watchMode: 'smart' | 'follow' | 'always' | 'off';
  pausedUntil: number;
  playbackActive?: boolean;
  bitRate: number;
};
export type QueueSummary = Record<string, any> & {
  pending?: { count: number; bytes: number };
  uploaded?: { count: number; bytes: number };
  rejected?: { count: number; bytes: number };
  todayMs: number;
  todaySpeechMs: number;
  todayWatchMs: number;
  todayWatchChunks: number;
  lastError?: string;
  lastUploadAt?: number;
  localBytes: number;
};
export type LiveLine = { text: string; at: number; language: string | null };
export type RecorderStatus = {
  permitted: boolean;
  config: RecorderConfig;
  running: boolean;
  quietHours?: { configured: boolean; active: boolean; start: string | null; end: string | null; timezone: string | null };
  recording?: boolean;
  speaking?: boolean;
  silenced?: boolean;
  level?: number;
  noise?: number;
  sessionId?: string;
  sessionStartedAt?: number;
  pausedUntil?: number;
  playbackActive?: boolean;
  lastError?: string | null;
  live: { status: string; languages: string[]; detected: string | null; lines: LiveLine[] } | null;
  liveSupported: boolean;
  queue: QueueSummary;
  watch: (Record<string, any> & { receivedAt?: number }) | null;
  watchCommandId?:string|null;
};

type State = {
  controlBusy: boolean;
  status: RecorderStatus | null;
  partial: string;
  lines: LiveLine[];
  level: number;
  noise: number;
  speech: boolean;
  playing: string | null;
  error: string;
};
export const useRecorder = create<State>(() => ({
  controlBusy: false,
  status: null,
  partial: '',
  lines: [],
  level: -90,
  noise: -55,
  speech: false,
  playing: null,
  error: '',
}));

export async function refreshRecorder(): Promise<RecorderStatus | null> {
  if (!Native?.recorderStatus) return null;
  const status: RecorderStatus = JSON.parse(await Native.recorderStatus());
  useRecorder.setState(s => ({
    status,
    lines: status.live?.lines?.length ? status.live.lines : s.lines,
  }));
  return status;
}

/** Microphone (required) and notifications (for the recorder's controls and alerts). */
export async function ensureRecorderPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const wanted: Permission[] = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
  if (Number(Platform.Version) >= 33)
    wanted.push(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  const result = await PermissionsAndroid.requestMultiple(wanted);
  return result[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === 'granted';
}

export async function startRecorder() {
  if (!(await ensureRecorderPermissions()))
    throw new Error(
      'Microphone access is off. Allow it in Android settings to record.',
    );
  await Native.recorderStart();
  await refreshRecorder();
}

export async function configureRecorder(patch: Partial<RecorderConfig>) {
  await Native.recorderConfigure(JSON.stringify(patch));
  await refreshRecorder();
}

/** Keeps the recorder alive when the app comes to the foreground (Android needs a visible app). */
export async function ensureRecorder() {
  if (!Native?.recorderEnsure) return;
  await Native.recorderEnsure();
}

let playlist: string[] = [];
export async function playChunks(ids: string[]) {
  playlist = ids.slice(1);
  if (!ids.length) return;
  useRecorder.setState({ playing: ids[0] });
  try {
    await Native.playRecording(ids[0], 0);
  } catch (e: any) {
    useRecorder.setState({ playing: null, error: e.message });
  }
}
export async function stopPlaying() {
  playlist = [];
  useRecorder.setState({ playing: null });
  await Native.stopPlayback();
}

export type WatchInstallInfo = {
  /** The watch app inside this phone APK; null in a build that does not carry it. */
  bundled: { versionCode: number; versionName: string } | null;
  /** What the watch last reported (watch app 1.9.3 and later). */
  watch: { versionCode: number; versionName: string } | null;
  paired: boolean;
  installedAt: number;
  installedVersion: string | null;
  busy: boolean;
};
export type WatchInstallStep = {
  phase: 'searching' | 'pairing' | 'paired' | 'connecting' | 'locating' | 'checking' | 'installing' | 'finishing' | 'done';
  percent?: number;
};
export type WatchInstallResult = {
  installed: boolean;
  versionName: string;
  previousVersionCode: number | null;
  wirelessDebuggingOff: boolean;
  needsWatchSetup: boolean;
};

export async function watchInstallInfo(): Promise<WatchInstallInfo | null> {
  if (!Native?.watchInstallInfo) return null;
  return JSON.parse(await Native.watchInstallInfo());
}

/** Installs the watch app this phone carries over the watch's Wireless debugging; pairs first when a code is given. */
export async function installOnWatch(
  code: string,
  address: string,
  onStep: (step: WatchInstallStep) => void,
): Promise<WatchInstallResult> {
  const sub = nativeEvents?.addListener('NexusWatchInstall', (raw: any) => {
    try {
      onStep(JSON.parse(raw));
    } catch {
      // A malformed progress event only skips one progress update.
    }
  });
  try {
    return JSON.parse(await Native.watchInstall(code, address));
  } finally {
    sub?.remove();
  }
}

/** Live level, draft text and state changes from the native recorder while the app is open. */
export function subscribeRecorder() {
  const live = nativeEvents?.addListener('NexusRecorderLive', (raw: any) => {
    let event: any;
    try {
      event = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (event.type === 'level')
      useRecorder.setState({
        level: event.level,
        noise: event.noise,
        speech: event.speech,
      });
    else if (event.type === 'partial')
      useRecorder.setState({ partial: event.text });
    else if (event.type === 'final')
      useRecorder.setState(s => ({
        partial: '',
        lines: [
          ...s.lines,
          { text: event.text, at: event.at, language: event.language },
        ].slice(-40),
      }));
    else void refreshRecorder().catch(() => {});
  });
  const playback = nativeEvents?.addListener('NexusPlayback', (raw: any) => {
    const event = JSON.parse(String(raw));
    if (event.state === 'done' && playlist.length) {
      const next = playlist.shift()!;
      useRecorder.setState({ playing: next });
      void Native.playRecording(next, 0).catch(() =>
        useRecorder.setState({ playing: null }),
      );
    } else useRecorder.setState({ playing: null });
  });
  return () => {
    live?.remove();
    playback?.remove();
  };
}

export function duration(ms: number) {
  const minutes = Math.round((ms || 0) / 60000);
  return minutes >= 60
    ? `${Math.floor(minutes / 60)} h ${minutes % 60} min`
    : `${minutes} min`;
}
export function bytes(n: number) {
  if (!n) return '0 MB';
  return n >= 1073741824
    ? `${(n / 1073741824).toFixed(1)} GB`
    : `${(n / 1048576).toFixed(n >= 10485760 ? 0 : 1)} MB`;
}
