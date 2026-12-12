import { Native, cached } from './native';
import { useApp } from './state';
import { read } from './services';
import { resumeCompanion } from './companion';
import { processMeetingInbox } from './meetingInbox';
import { processAI } from './inference';
import {syncDeviceIntelligence} from './deviceIntelligence';
export async function backgroundCompanion() {
  const raw = await Native.getSession();
  if (!raw) return;
  if (!useApp.getState().session) useApp.setState({ session: JSON.parse(raw) });
  const settings = await read('/settings').catch(() =>
    cached<any>('/settings'),
  );
  // Autopilot keeps a rolling week armed even when background companion work is off.

  if (settings?.preferences?.backgroundCompanion === false) return;
  useApp.setState({ language: settings?.preferences?.language ?? 'en' });
  await processMeetingInbox().catch(() => {});
  await resumeCompanion(true);
  await syncDeviceIntelligence().catch(()=>{});
  await processAI(true);
}
