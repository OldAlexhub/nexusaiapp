import { DateTime } from 'luxon';
import quran from './generated/quran.json';
import { collection } from './Supplications';
import { remembranceAt } from './remembrance';
import { Native, cached, saveCache } from './native';
import { prayerDay } from '../shared/core/prayer';

/**
 * Autopilot: zero-touch worship and calendar delivery. Items become ordinary Android
 * notifications at their time; the paired Galaxy Watch mirrors them.
 * Every religious text here comes from bundled, attributed sources — nothing is generated.
 */
export type Autopilot = {
  enabled: boolean;
  prayer: boolean;
  afterPrayer: boolean;
  /** Which prayers get the after-prayer remembrance when afterPrayer is on. */
  afterPrayerFor: 'all' | 'fajr_maghrib';
  afterPrayerMinutes: number;
  morningEvening: boolean;
  /** Rotating Quranic dhikr and du'a, spread between zikrFrom and zikrTo; 0 turns it off. */
  zikrPerDay: number;
  zikrFrom: string;
  zikrTo: string;
  quran: boolean;
  quranVerses: number;
  /** Portions a day: after Fajr; then after Maghrib; then after Dhuhr. */
  quranPerDay: number;
  friday: boolean;
  calendar: boolean;
  calendarLeadMinutes: number;
  agenda: boolean;
  agendaTime: string;
  language: 'both' | 'ar' | 'en';
};
export const defaultAutopilot: Autopilot = {
  enabled: true,
  prayer: true,
  afterPrayer: true,
  afterPrayerFor: 'all',
  afterPrayerMinutes: 15,
  morningEvening: true,
  zikrPerDay: 3,
  zikrFrom: '09:00',
  zikrTo: '21:00',
  quran: true,
  quranVerses: 5,
  quranPerDay: 1,
  friday: true,
  calendar: true,
  calendarLeadMinutes: 10,
  agenda: true,
  agendaTime: '07:30',
  language: 'both',
};
/** A rotation position: anchorIndex is the position on anchorDate; each day advances by the daily amount. */
export type QuranProgress = { anchorDate: string; anchorIndex: number };
export type AutopilotItem = {
  key: string;
  at: number;
  title: string;
  body: string;
  classification: 'religious';
};

const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
const NAMES: Record<(typeof PRAYERS)[number], [string, string]> = {
  fajr: ['Fajr', 'الفجر'],
  dhuhr: ['Dhuhr', 'الظهر'],
  asr: ['Asr', 'العصر'],
  maghrib: ['Maghrib', 'المغرب'],
  isha: ['Isha', 'العشاء'],
};
const AFTER_PRAYER = {
  arabic: [
    'أَسْتَغْفِرُ اللَّهَ ×٣',
    'اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ، تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ',
    'سُبْحَانَ اللَّهِ ×٣٣ · الْحَمْدُ لِلَّهِ ×٣٣ · اللَّهُ أَكْبَرُ ×٣٣',
    'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
  ].join('\n'),
  english:
    'I seek Allah’s forgiveness (3×). O Allah, You are Peace and from You is peace; blessed are You, Owner of majesty and honour. Glory be to Allah, Praise be to Allah, Allah is greatest (33× each), then: There is no god but Allah alone, with no partner; His is sovereignty and praise, and He has power over everything.',
  reference: 'Sahih Muslim 591, 597',
};
const FRIDAY =
  'Make time for Quran and prepare for Friday prayer. Check your mosque’s Jumuah time; this reminder follows calculated Dhuhr.';
/** Quran portion times by count, in reading order: after Fajr; + after Maghrib; + after Dhuhr. */
const QURAN_SLOTS: Record<number, [string, number][]> = {
  1: [['fajr', 45]],
  2: [['fajr', 45], ['maghrib', 45]],
  3: [['fajr', 45], ['dhuhr', 40], ['maghrib', 45]],
};

function compose(language: Autopilot['language'], arabic: string, english: string, reference: string) {
  const parts =
    language === 'ar' ? [arabic] : language === 'en' ? [english] : [arabic, english];
  return [...parts, reference].filter(Boolean).join('\n\n');
}
function title(language: Autopilot['language'], en: string, ar: string) {
  return language === 'ar' ? ar : language === 'en' ? en : `${en} · ${ar}`;
}
const verses = quran.verses as { surah: number; ayah: number; arabic: string; english: string }[];
const chapters = quran.chapters as { number: number; name: string; count: number }[];
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value)));
const daysSince = (progress: QuranProgress, date: string) =>
  Math.round(DateTime.fromISO(date).diff(DateTime.fromISO(progress.anchorDate), 'days').days);

/**
 * The portion continues from the anchor; each day advances by count × perDay verses, and
 * slot k of the day starts k portions later. It never repeats until the whole Quran is read.
 */
export function quranPortion(progress: QuranProgress, date: string, count: number, slot = 0, perDay = 1) {
  const n = clamp(count, 1, 20);
  const index = progress.anchorIndex + (daysSince(progress, date) * clamp(perDay, 1, 3) + slot) * n;
  const start = ((index % verses.length) + verses.length) % verses.length;
  return Array.from({ length: n }, (_, i) => verses[(start + i) % verses.length]);
}
function portionReference(rows: typeof verses) {
  const a = rows[0],
    b = rows[rows.length - 1];
  return a.surah === b.surah
    ? `${a.surah}:${a.ayah}${b.ayah !== a.ayah ? `–${b.ayah}` : ''}`
    : `${a.surah}:${a.ayah} – ${b.surah}:${b.ayah}`;
}

/** Position in the remembrance rotation for slot k of a date. */
export function zikrPosition(progress: QuranProgress, date: string, perDay: number, slot: number) {
  return Math.max(0, progress.anchorIndex + daysSince(progress, date) * perDay + slot);
}

/**
 * When a daily amount changes, move the anchor to today at today's current position, so the
 * rotation continues where it was instead of jumping (no skipped or repeated verses).
 */
export function reanchor(progress: QuranProgress, today: string, oldPerDay: number, wrap?: number): QuranProgress {
  const index = progress.anchorIndex + daysSince(progress, today) * oldPerDay;
  return { anchorDate: today, anchorIndex: wrap ? ((index % wrap) + wrap) % wrap : Math.max(0, index) };
}

/** How many worship notifications a normal (non-Friday) day brings with these settings. */
export function dailyCount(config: Autopilot) {
  const on = (value: boolean) => config.enabled && value;
  const counts = {
    prayer: on(config.prayer) ? 5 : 0,
    afterPrayer: on(config.afterPrayer) ? (config.afterPrayerFor === 'all' ? 5 : 2) : 0,
    morningEvening: on(config.morningEvening) ? 2 : 0,
    zikr: config.enabled ? clamp(config.zikrPerDay, 0, 8) : 0,
    quran: on(config.quran) ? clamp(config.quranPerDay, 1, 3) : 0,
  };
  return { ...counts, total: Object.values(counts).reduce((a, b) => a + b, 0) };
}

/** Pure planner, easy to test: seven days of worship items from the owner's prayer settings. */
export function worshipPlan(
  config: Autopilot,
  prayerSettings: any,
  now: Date,
  progress: QuranProgress,
  zikr: QuranProgress = { anchorDate: progress.anchorDate, anchorIndex: 0 },
): AutopilotItem[] {
  if (!config.enabled || !prayerSettings) return [];
  const lang = config.language;
  const items: AutopilotItem[] = [];
  const add = (key: string, at: number, t: string, body: string) => {
    if (Number.isFinite(at) && at > now.getTime())
      items.push({ key, at, title: t, body, classification: 'religious' });
  };
  const morning = collection.find(c => c.title === 'Morning remembrance')!;
  const evening = collection.find(c => c.title === 'Evening remembrance')!;
  const today = DateTime.fromJSDate(now).setZone(prayerSettings.timezone);
  const zikrPerDay = clamp(config.zikrPerDay, 0, 8);
  const quranPerDay = clamp(config.quranPerDay, 1, 3);
  for (let d = 0; d < 7; d++) {
    const date = today.plus({ days: d }).toISODate()!;
    const day = prayerDay(prayerSettings, date);
    const times = new Map(day.prayers.map(p => [p.name, p]));
    const at = (name: string, minutes = 0) => {
      const p = times.get(name as any);
      return p?.at ? Date.parse(p.at) + minutes * 60000 : NaN;
    };
    const taken: number[] = [];
    const place = (key: string, when: number, t: string, body: string) => {
      add(key, when, t, body);
      if (Number.isFinite(when)) taken.push(when);
    };
    PRAYERS.forEach((name, i) => {
      const p = times.get(name);
      if (!p?.at) return;
      const [en, ar] = NAMES[name];
      if (config.prayer) {
        const next = PRAYERS[i + 1] ? times.get(PRAYERS[i + 1]) : null;
        const nextLine = next?.local
          ? lang === 'ar'
            ? `التالية: ${NAMES[next.name as (typeof PRAYERS)[number]][1]} ${next.local}`
            : `Next: ${NAMES[next.name as (typeof PRAYERS)[number]][0]} ${next.local}`
          : '';
        place(
          `prayer:${date}:${name}`,
          at(name),
          title(lang, `${en} · ${p.local}`, `${ar} · ${p.local}`),
          [
            lang === 'ar' ? `حان الآن وقت صلاة ${ar}` : `It is time for ${en}.`,
            p.source === 'mosque_override' && p.mosque ? p.mosque : '',
            nextLine,
          ]
            .filter(Boolean)
            .join('\n'),
        );
      }
      if (config.afterPrayer && (config.afterPrayerFor !== 'fajr_maghrib' || name === 'fajr' || name === 'maghrib'))
        place(
          `after:${date}:${name}`,
          at(name, config.afterPrayerMinutes),
          title(lang, `After ${en} · remembrance`, `أذكار بعد ${ar}`),
          compose(lang, AFTER_PRAYER.arabic, AFTER_PRAYER.english, AFTER_PRAYER.reference),
        );
    });
    if (config.morningEvening) {
      place(
        `morning:${date}`,
        at('fajr', 30),
        title(lang, 'Morning remembrance', 'أذكار الصباح'),
        compose(lang, morning.arabic, morning.meaning, morning.reference),
      );
      place(
        `evening:${date}`,
        at('maghrib', 30),
        title(lang, 'Evening remembrance', 'أذكار المساء'),
        compose(lang, evening.arabic, evening.meaning, evening.reference),
      );
    }
    if (config.quran)
      for (let slot = 0; slot < quranPerDay; slot++) {
        const rows = quranPortion(progress, date, config.quranVerses, slot, quranPerDay);
        const ref = portionReference(rows);
        const name = chapters[rows[0].surah - 1]?.name ?? '';
        const part = quranPerDay > 1 ? ` (${slot + 1}/${quranPerDay})` : '';
        place(
          slot === 0 ? `quran:${date}` : `quran:${date}:${slot}`,
          at(...QURAN_SLOTS[quranPerDay][slot]),
          title(lang, `Daily Quran${part} · ${ref}`, `ورد اليوم${part} · ${name} ${ref}`),
          compose(
            lang,
            rows.map(v => `${v.arabic} ﴿${v.ayah}﴾`).join('\n'),
            rows.map(v => `(${v.ayah}) ${v.english}`).join(' '),
            `Quran ${ref} · Tanzil text, Pickthall meaning`,
          ),
        );
      }
    if (config.friday && DateTime.fromISO(date).weekday === 5)
      place(
        `friday:${date}`,
        at('dhuhr', -60),
        title(lang, 'Friday · Jumuah today', 'الجمعة · صلاة الجمعة اليوم'),
        lang === 'ar'
          ? 'خصص وقتًا للقرآن واستعد لصلاة الجمعة. تحقق من موعد الجمعة في مسجدك؛ هذا التذكير يتبع وقت الظهر المحسوب.'
          : FRIDAY,
      );
    if (zikrPerDay > 0) {
      // Evenly spaced inside the owner's hours, nudged away from other worship alerts.
      const clock = (value: string) => {
        const [h, m] = value.split(':').map(Number);
        return DateTime.fromISO(date, { zone: prayerSettings.timezone }).set({ hour: h, minute: m }).toMillis();
      };
      const from = clock(config.zikrFrom),
        to = Math.max(clock(config.zikrTo), from + 3600000),
        step = (to - from) / zikrPerDay;
      for (let slot = 0; slot < zikrPerDay; slot++) {
        let when = Math.round(from + (slot + 0.5) * step);
        for (let tries = 0; tries < 6 && taken.some(t => Math.abs(t - when) < 10 * 60000); tries++) when += 15 * 60000;
        const item = remembranceAt(zikrPosition(zikr, date, zikrPerDay, slot));
        place(
          `zikr:${date}:${slot}`,
          when,
          title(lang, `Remembrance · ${item.title}`, `ذكر ودعاء · ${item.titleAr}`),
          compose(lang, item.arabic, item.english, item.reference),
        );
      }
    }
  }
  return items.sort((a, b) => a.at - b.at);
}

export async function loadAutopilot(): Promise<Autopilot> {
  return { ...defaultAutopilot, ...((await cached<Partial<Autopilot>>('autopilot')) ?? {}) };
}

async function ownerToday() {
  const settings = await cached<any>('/settings');
  return DateTime.now().setZone(settings?.prayer?.timezone ?? 'local').toISODate()!;
}
async function progressFor(key: 'autopilot.quran' | 'autopilot.zikr') {
  let progress = await cached<QuranProgress>(key);
  if (!progress) {
    progress = { anchorDate: await ownerToday(), anchorIndex: 0 };
    await saveCache(key, progress);
  }
  return progress;
}

let running: Promise<void> | null = null;
/** Safe to call often: from app resume, background work and settings changes. */
export function refreshAutopilot(): Promise<void> {
  if (running) return running;
  running = (async () => {
    const config = await loadAutopilot();
    await Native.autopilotConfigure(JSON.stringify(config));
    const settings = await cached<any>('/settings');
    const pending = await cached<any>('pendingPrayer');
    const prayer = pending?.prayer ?? settings?.prayer ?? null;
    const items = worshipPlan(config, prayer, new Date(), await progressFor('autopilot.quran'), await progressFor('autopilot.zikr'));
    await Native.autopilotApply('worship', JSON.stringify(items));
  })().finally(() => {
    running = null;
  });
  return running;
}

export async function saveAutopilot(value: Autopilot) {
  const before = await loadAutopilot();
  const today = await ownerToday();
  const quranBefore = clamp(before.quranVerses, 1, 20) * clamp(before.quranPerDay, 1, 3);
  if (before.quranVerses !== value.quranVerses || before.quranPerDay !== value.quranPerDay) {
    const progress = await cached<QuranProgress>('autopilot.quran');
    if (progress) await saveCache('autopilot.quran', reanchor(progress, today, quranBefore, verses.length));
  }
  if (clamp(before.zikrPerDay, 0, 8) !== clamp(value.zikrPerDay, 0, 8)) {
    const progress = await cached<QuranProgress>('autopilot.zikr');
    if (progress) await saveCache('autopilot.zikr', reanchor(progress, today, clamp(before.zikrPerDay, 0, 8)));
  }
  await saveCache('autopilot', value);
  await refreshAutopilot();
}

/** Restart the daily Quran portion at a chosen verse (index into the bundled mushaf order). */
export async function setQuranStart(surah: number, ayah: number) {
  const index = verses.findIndex(v => v.surah === surah && v.ayah === ayah);
  if (index < 0) throw new Error('Choose a valid chapter and verse');
  await saveCache('autopilot.quran', { anchorDate: await ownerToday(), anchorIndex: index });
  await refreshAutopilot();
}
