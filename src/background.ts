import { Native, cached } from './native';
import { useApp } from './state';
import { read } from './services';
import { resumeCompanion } from './companion';
export async function backgroundCompanion() {
  const raw = await Native.getSession();
  if (!raw) return;
  if (!useApp.getState().session) useApp.setState({ session: JSON.parse(raw) });
  const settings = await read('/settings').catch(() =>
    cached<any>('/settings'),
  );
  if (settings?.preferences?.backgroundCompanion === false) return;
  useApp.setState({ language: settings?.preferences?.language ?? 'en' });
  await resumeCompanion(true);
}
