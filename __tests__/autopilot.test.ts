jest.mock('../src/native', () => ({ Native: {}, cached: jest.fn(), saveCache: jest.fn() }));
import { defaultAutopilot, quranPortion, worshipPlan } from '../src/autopilot';

const prayer = {
  latitude: 40.7128,
  longitude: -74.006,
  timezone: 'America/New_York',
  method: 'NorthAmerica',
};
const progress = { anchorDate: '2026-12-08', anchorIndex: 0 };
const now = new Date('2026-12-08T05:00:00Z'); // 00:00 New York, before Fajr

describe('autopilot worship plan', () => {
  it('schedules a full sourced week ahead in time order', () => {
    const items = worshipPlan(defaultAutopilot, prayer, now, progress);
    const keys = items.map(i => i.key);
    // 5 prayers + 5 after-prayer + morning + evening + Quran per day; Friday 2026-12-11 adds one.
    expect(items).toHaveLength(7 * 13 + 1);
    expect(keys).toContain('prayer:2026-12-08:fajr');
    expect(keys).toContain('after:2026-12-08:isha');
    expect(keys).toContain('friday:2026-12-11');
    expect(keys.some(k => k.includes('sunrise'))).toBe(false);
    expect(items.every((v, i) => i === 0 || items[i - 1].at <= v.at)).toBe(true);
    expect(items.every(v => v.at > now.getTime())).toBe(true);
    const after = items.find(i => i.key === 'after:2026-12-08:dhuhr')!;
    const dhuhr = items.find(i => i.key === 'prayer:2026-12-08:dhuhr')!;
    expect(after.at - dhuhr.at).toBe(15 * 60000);
    expect(after.body).toContain('Sahih Muslim 591, 597');
    expect(items.find(i => i.key === 'morning:2026-12-08')!.body).toContain('Abu Dawud 5082');
  });

  it('respects language and switches', () => {
    const items = worshipPlan(
      { ...defaultAutopilot, language: 'en', afterPrayer: false, quran: false, morningEvening: false, friday: false },
      prayer,
      now,
      progress,
    );
    expect(items).toHaveLength(7 * 5);
    expect(items[0].title).toMatch(/^Fajr · \d\d:\d\d$/);
    expect(items[0].body).not.toMatch(/[\u0600-\u06FF]/);
    expect(worshipPlan({ ...defaultAutopilot, enabled: false }, prayer, now, progress)).toEqual([]);
    expect(worshipPlan(defaultAutopilot, null, now, progress)).toEqual([]);
  });

  it('advances the daily Quran portion and wraps the mushaf', () => {
    expect(quranPortion(progress, '2026-12-08', 5).map(v => `${v.surah}:${v.ayah}`)).toEqual([
      '1:1', '1:2', '1:3', '1:4', '1:5',
    ]);
    expect(quranPortion(progress, '2026-12-09', 5)[0]).toMatchObject({ surah: 1, ayah: 6 });
    expect(quranPortion(progress, '2026-12-10', 5)[0]).toMatchObject({ surah: 2, ayah: 4 });
    const last = quranPortion({ anchorDate: '2026-12-08', anchorIndex: 6234 }, '2026-12-08', 3);
    expect(last.map(v => `${v.surah}:${v.ayah}`)).toEqual(['114:5', '114:6', '1:1']);
    const plan = worshipPlan(defaultAutopilot, prayer, now, progress);
    expect(plan.find(i => i.key === 'quran:2026-12-08')!.title).toContain('1:1–5');
  });
});
