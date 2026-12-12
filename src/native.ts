import { NativeModules, NativeEventEmitter } from 'react-native';
export const Native = NativeModules.NexusNative as {
  uuid(): Promise<string>;
  widgetInfo(): Promise<string>;
  widgetPin(): Promise<boolean>;
  widgetAgendaTitles(enabled: boolean): Promise<boolean>;
  recorderStart(): Promise<boolean>;
  recorderStop(): Promise<boolean>;
  recorderPause(minutes: number): Promise<boolean>;
  recorderResume(): Promise<boolean>;
  recorderEnsure(): Promise<boolean>;
  recorderStatus(): Promise<string>;
  calendarSnapshot(): Promise<string>;
  watchPublish(value: string): Promise<boolean>;
  watchRequests(): Promise<string>;
  watchAck(id: string): Promise<boolean>;
  recorderConfigure(patch: string): Promise<string>;
  recorderRecent(limit: number): Promise<string>;
  recorderUploadNow(): Promise<boolean>;
  watchInstallInfo(): Promise<string>;
  watchInstallCancel(): void;
  watchInstall(code: string, address: string): Promise<string>;
  playRecording(chunkId: string, offsetMs: number): Promise<boolean>;
  stopPlayback(): Promise<boolean>;
  playbackStatus(): Promise<string>;
  pausePlayback(paused: boolean): Promise<boolean>;
  seekPlayback(positionMs: number): Promise<boolean>;
  openAppSettings(): void;
  getSession(): Promise<string | null>;
  connectPersonal(token: string | null): Promise<string>;
  copyText(text: string): Promise<boolean>;
  dictate(language: string): Promise<string | null>;
  setSession(value: string): Promise<boolean>;
  signOut(): Promise<boolean>;
  ensureSynced(): Promise<boolean>;
  chooseDateTime(initial: number, withTime: boolean): Promise<number | null>;
  exportReport(id: string, format: string): Promise<boolean>;
  exportConversationReport(id: string, share: boolean): Promise<boolean>;
  saveConversationPdf(id: string): Promise<boolean>;
  cacheGet(key: string): Promise<string | null>;
  clearReadCache(): Promise<boolean>;
  cacheSet(key: string, value: string): Promise<boolean>;
  enqueue(value: string): Promise<boolean>;
  pending(): Promise<string>;
  pendingResult(
    id: string,
    status: string,
    error: string | null,
  ): Promise<boolean>;
  resolvePending(id: string, replacement: string): Promise<boolean>;
  scheduleNotifications(plan: string): Promise<boolean>;
  status(): Promise<string>;
  exactAlarmSettings(): void;
  autopilotConfigure(config: string): Promise<boolean>;
  autopilotApply(group: 'worship', items: string): Promise<boolean>;
  autopilotStatus(): Promise<string>;
  autopilotTest(): Promise<boolean>;
  batterySettings(): void;
  getLocation(): Promise<string>;
  consumeShare(): Promise<string | null>;
  pickTranscript(): Promise<string | null>;
  speak(text: string, language: string): Promise<boolean>;
  stopSpeech(): Promise<boolean>;
  attachMeetingAudio(id: string): Promise<string | null>;
  stopSpeaking(): void;
  chatAccounts(): Promise<string>;
  chatAuthorize(clientId: string | null): Promise<string>;
  chatSelect(clientId: string): Promise<string>;
  chatDisconnect(clientId: string): Promise<string>;
  chatModels(): Promise<string>;
  chatInfer(request: string, requestId: string): Promise<string>;
  chatCancel(): void;
  addListener(name: string): void;
  removeListeners(count: number): void;
};
export const nativeEvents = Native
  ? new NativeEventEmitter(NativeModules.NexusNative)
  : null;
export async function cached<T = any>(key: string): Promise<T | null> {
  const raw = await Native.cacheGet(key);
  return raw ? JSON.parse(raw) : null;
}
export async function saveCache(key: string, value: unknown) {
  await Native.cacheSet(key, JSON.stringify(value));
}
