import { NativeModules, NativeEventEmitter } from 'react-native';
export const Native = NativeModules.NexusNative as {
  uuid(): Promise<string>;
  captureService(enabled: boolean): Promise<boolean>;
  captureServiceStatus(): Promise<boolean>;
  captureStandbyStatus(): Promise<string>;
  captureAutomatic(enabled: boolean): Promise<boolean>;
  glassesSession(enabled: boolean): Promise<boolean>;
  glassesSessionStatus(): Promise<string>;
  openMemoMind(): Promise<boolean>;
  getSession(): Promise<string | null>;
  connectPersonal(token: string | null): Promise<string>;
  copyText(text: string): Promise<boolean>;
  dictate(language: string): Promise<string | null>;
  setSession(value: string): Promise<boolean>;
  signOut(): Promise<boolean>;
  ensureSynced(): Promise<boolean>;
  chooseDateTime(initial: number, withTime: boolean): Promise<number | null>;
  exportReport(id: string, format: string): Promise<boolean>;
  cacheGet(key: string): Promise<string | null>;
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
