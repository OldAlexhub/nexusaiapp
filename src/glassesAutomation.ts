import { AppState } from 'react-native';
import { Native, cached } from './native';
import { request } from './services';

/** Start only from the visible app; Android controls background wake-up and time limits. */
export async function ensureGlassesSession() {
  if (AppState.currentState !== 'active') return;
  const settings = await cached<any>('/settings');
  if (settings?.preferences?.backgroundCompanion === false) return;
  const status = JSON.parse(await Native.glassesSessionStatus());
  if (status.active || status.automatic === false) return;
  const devices = await request('/wearables');
  if (
    AppState.currentState === 'active' &&
    devices.items?.some(
      (d: any) => !d.revoked_at && Date.parse(d.expires_at) > Date.now(),
    )
  )
    await Native.glassesSession(true);
}
