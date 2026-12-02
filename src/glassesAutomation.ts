import { AppState } from 'react-native';
import { Native, cached } from './native';
import { request } from './services';
import { useApp } from './state';
import { startCaptureBridge, stopCaptureBridge, useCapture } from './captureBridge';

let checking: Promise<void> | null = null;
let nextCheck = 0;
/** Arm the receiver once a glasses plugin is linked. No per-session start step. */
export function ensureGlassesSession() {
  if (checking) return checking;
  if (AppState.currentState !== 'active' || !useApp.getState().session) return Promise.resolve();
  checking = (async () => {
    const status = JSON.parse(await Native.captureStandbyStatus());
    if (!status.automatic) {
      if (useCapture.getState().enabled) await stopCaptureBridge();
      useCapture.setState({ phase: 'Standby paused' });
      return;
    }
    if (status.active) { await startCaptureBridge(); return; }
    if (Date.now() < nextCheck) return;
    nextCheck = Date.now() + 15000;
    const owner = useApp.getState().session?.ownerId;
    const devices = await request('/wearables').catch(() => cached<any>('/wearables'));
    if (!devices?.items?.some((d: any) => !d.revoked_at && Date.parse(d.expires_at) > Date.now())) return;
    if (AppState.currentState !== 'active' || useApp.getState().session?.ownerId !== owner) return;
    if (JSON.parse(await Native.captureStandbyStatus()).automatic) await startCaptureBridge();
  })().finally(() => { checking = null; });
  return checking;
}

export async function setGlassesStandby(enabled: boolean) {
  await Native.captureAutomatic(enabled);
  nextCheck = 0;
  if (enabled) await ensureGlassesSession();
  else { await stopCaptureBridge(); useCapture.setState({ phase: 'Standby paused' }); }
}
