import { Native, cached, saveCache } from './native';
import { request } from './services';
let writing: Promise<unknown> = Promise.resolve();
let importing: Promise<number> | null = null;
/** Only processes text explicitly shared to Nexus. Keep the encrypted copy until saved. */
export function processMeetingInbox(): Promise<number> {
  if (importing) return importing;
  importing = (async () => {
    const settings = await cached<any>('/settings');
    if (settings?.preferences?.autoOrganizeImports === false) return 0;
    let saved = 0;
    for (const shared of (await pendingMeetings()).slice(0, 5)) {
      const result = await request('/meetings/native', {
        text: shared.text,
        title: shared.title,
        filename: shared.filename,
        provider: 'memomind',
      });
      if (!result.record?.id)
        throw new Error('The shared result is still waiting to be saved.');
      await removeMeeting(shared.shareId);
      saved++;
    }
    return saved;
  })().finally(() => {
    importing = null;
  });
  return importing;
}
export async function pendingMeetings(): Promise<any[]> {
  await writing;
  return (await cached<any[]>('meeting-inbox')) ?? [];
}
export function queueMeeting(value: any): Promise<any> {
  const result = writing.then(async () => {
    const items = (await cached<any[]>('meeting-inbox')) ?? [];
    const old = items.find(v => v.text === value.text);
    if (old) return old;
    if (JSON.stringify(items).length + JSON.stringify(value).length > 3000000)
      throw new Error(
        'Your shared-meeting inbox is full. Reconnect Nexus to save pending meetings, then share this result again.',
      );
    const item = { ...value, shareId: await Native.uuid() };
    await saveCache('meeting-inbox', [...items, item]);
    return item;
  });
  writing = result.catch(() => {});
  return result;
}
export function removeMeeting(shareId: string) {
  const result = writing.then(async () => {
    const items = (await cached<any[]>('meeting-inbox')) ?? [];
    await saveCache(
      'meeting-inbox',
      items.filter(v => v.shareId !== shareId),
    );
  });
  writing = result.catch(() => {});
  return result;
}
