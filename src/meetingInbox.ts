import { Native, cached, saveCache } from './native';
let writing: Promise<unknown> = Promise.resolve();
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
