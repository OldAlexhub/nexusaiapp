jest.mock('../src/native', () => ({ Native: {}, cached: jest.fn(), saveCache: jest.fn() }));
import quran from '../src/generated/quran.json';
import { dailyCount, defaultAutopilot, quranPortion, reanchor, worshipPlan } from '../src/autopilot';
import { remembrance, remembranceAt } from '../src/remembrance';

const prayer = {
  latitude: 40.7128,
  longitude: -74.006,
  timezone: 'America/New_York',
  method: 'NorthAmerica',
};
const progress = { anchorDate: '2026-12-08', anchorIndex: 0 };
const now = new Date('2026-12-08T05:00:00Z'); // 00:00 New York, before Fajr
const hour = (at: number) =>
  Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(at));

describe('autopilot worship plan', () => {
  it('schedules a full sourced week ahead in time order', () => {
    const items = worshipPlan(defaultAutopilot, prayer, now, progress);
    const keys = items.map(i => i.key);
    // 5 prayers + 5 after-prayer + morning + evening + Quran + 3 zikr per day; Friday 2026-12-11 adds one.
    expect(items).toHaveLength(7 * 16 + 1);
    expect(dailyCount(defaultAutopilot)).toMatchObject({ total: 16, zikr: 3, afterPrayer: 5 });
    expect(keys).toContain('prayer:2026-12-08:fajr');
    expect(keys).toContain('after:2026-12-08:isha');
    expect(keys).toContain('friday:2026-12-11');
    expect(keys).toContain('zikr:2026-12-08:2');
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
      { ...defaultAutopilot, language: 'en', afterPrayer: false, quran: false, morningEvening: false, friday: false, zikrPerDay: 0 },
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

  it('limits after-prayer remembrance to Fajr and Maghrib when chosen', () => {
    const config = { ...defaultAutopilot, afterPrayerFor: 'fajr_maghrib' as const };
    const after = worshipPlan(config, prayer, now, progress).filter(i => i.key.startsWith('after:2026-12-08'));
    expect(after.map(i => i.key)).toEqual(['after:2026-12-08:fajr', 'after:2026-12-08:maghrib']);
    expect(dailyCount(config).afterPrayer).toBe(2);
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

  it('spreads several Quran portions a day without gaps or repeats', () => {
    const plan = worshipPlan({ ...defaultAutopilot, quranPerDay: 3, quranVerses: 3 }, prayer, now, progress);
    const refs = plan.filter(i => i.key.startsWith('quran:')).map(i => i.body.match(/Quran (.+?) · Tanzil/)![1]);
    expect(refs.slice(0, 4)).toEqual(['1:1–3', '1:4–6', '1:7 – 2:2', '2:3–5']);
    expect(new Set(refs).size).toBe(refs.length);
    expect(dailyCount({ ...defaultAutopilot, quranPerDay: 3 }).quran).toBe(3);
  });

  it('re-anchors so a changed amount continues where it was', () => {
    // Three days at 5 verses a day reached index 15; switching to 10 continues from there.
    const moved = reanchor(progress, '2026-12-11', 5, 6236);
    expect(moved).toEqual({ anchorDate: '2026-12-11', anchorIndex: 15 });
    expect(quranPortion(moved, '2026-12-11', 10)[0]).toBe(quranPortion(progress, '2026-12-11', 5)[0]);
    expect(reanchor({ anchorDate: '2026-12-08', anchorIndex: 4 }, '2026-12-10', 3)).toEqual({ anchorDate: '2026-12-10', anchorIndex: 10 });
  });
});

describe('rotating remembrance', () => {
  it('uses verified Quran text for every entry', () => {
    const verses = quran.verses as { surah: number; ayah: number }[];
    expect(remembrance.length).toBeGreaterThanOrEqual(60);
    expect(new Set(remembrance.map(r => r.key)).size).toBe(remembrance.length);
    for (const r of remembrance) {
      const [surah, range] = r.key.split(':');
      const [from, to = from] = range.split('–').map(Number);
      for (let ayah = Number(from); ayah <= Number(to); ayah++)
        expect(verses.some(v => v.surah === Number(surah) && v.ayah === ayah)).toBe(true);
      expect(r.arabic).toMatch(/[\u0600-\u06FF]/);
      expect(r.english.length).toBeGreaterThan(10);
      expect(r.reference).toContain('Tanzil text, Pickthall meaning');
    }
  });

  it('never repeats an item until every one has been shown, across cycles too', () => {
    const n = remembrance.length;
    for (let cycle = 0; cycle < 4; cycle++) {
      const keys = Array.from({ length: n }, (_, i) => remembranceAt(cycle * n + i).key);
      expect(new Set(keys).size).toBe(n);
      if (cycle) expect(remembranceAt(cycle * n).key).not.toBe(remembranceAt(cycle * n - 1).key);
    }
  });

  it('schedules different adhkar inside the chosen hours, away from other alerts', () => {
    const config = { ...defaultAutopilot, zikrPerDay: 4, zikrFrom: '08:00', zikrTo: '22:00' };
    const plan = worshipPlan(config, prayer, now, progress, { anchorDate: '2026-12-08', anchorIndex: 0 });
    const zikr = plan.filter(i => i.key.startsWith('zikr:'));
    expect(zikr).toHaveLength(7 * 4);
    expect(new Set(zikr.map(i => i.body)).size).toBe(zikr.length);
    for (const z of zikr) {
      expect(hour(z.at)).toBeGreaterThanOrEqual(8);
      expect(hour(z.at)).toBeLessThan(23);
      expect(z.title).toMatch(/^Remembrance · .+ · ذكر ودعاء · /);
      const others = plan.filter(i => !i.key.startsWith('zikr:') && Math.abs(i.at - z.at) < 10 * 60000);
      expect(others).toEqual([]);
    }
    // Rescheduling is stable: the same slot keeps the same item.
    const again = worshipPlan(config, prayer, now, progress, { anchorDate: '2026-12-08', anchorIndex: 0 });
    expect(again.filter(i => i.key.startsWith('zikr:')).map(i => i.body)).toEqual(zikr.map(i => i.body));
    expect(dailyCount({ ...defaultAutopilot, zikrPerDay: 0 }).zikr).toBe(0);
  });
});
