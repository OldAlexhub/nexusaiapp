import { DateTime } from 'luxon';
import quran from './generated/quran.json';
import { collection } from './Supplications';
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
  afterPrayerMinutes: number;
  morningEvening: boolean;
  quran: boolean;
  quranVerses: number;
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
  afterPrayerMinutes: 15,
  morningEvening: true,
  quran: true,
  quranVerses: 5,
  friday: true,
  calendar: true,
  calendarLeadMinutes: 10,
  agenda: true,
  agendaTime: '07:30',
  language: 'both',
};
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

/** The day's portion continues from the anchor; each day advances by the chosen verse count. */
export function quranPortion(progress: QuranProgress, date: string, count: number) {
  const days = Math.round(
    DateTime.fromISO(date).diff(DateTime.fromISO(progress.anchorDate), 'days').days,
  );
  const n = Math.max(1, Math.min(20, Math.round(count)));
  const start =
    (((progress.anchorIndex + days * n) % verses.length) + verses.length) % verses.length;
  return Array.from({ length: n }, (_, i) => verses[(start + i) % verses.length]);
}
function portionReference(rows: typeof verses) {
  const a = rows[0],
    b = rows[rows.length - 1];
  return a.surah === b.surah
    ? `${a.surah}:${a.ayah}${b.ayah !== a.ayah ? `–${b.ayah}` : ''}`
    : `${a.surah}:${a.ayah} – ${b.surah}:${b.ayah}`;
}

/** Pure planner, easy to test: seven days of worship items from the owner's prayer settings. */
export function worshipPlan(
  config: Autopilot,
  prayerSettings: any,
  now: Date,
  progress: QuranProgress,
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
  for (let d = 0; d < 7; d++) {
    const date = today.plus({ days: d }).toISODate()!;
    const day = prayerDay(prayerSettings, date);
    const times = new Map(day.prayers.map(p => [p.name, p]));
    const at = (name: string, minutes = 0) => {
      const p = times.get(name as any);
      return p?.at ? Date.parse(p.at) + minutes * 60000 : NaN;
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
        add(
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
      if (config.afterPrayer)
        add(
          `after:${date}:${name}`,
          at(name, config.afterPrayerMinutes),
          title(lang, `After ${en} · remembrance`, `أذكار بعد ${ar}`),
          compose(lang, AFTER_PRAYER.arabic, AFTER_PRAYER.english, AFTER_PRAYER.reference),
        );
    });
    if (config.morningEvening) {
      add(
        `morning:${date}`,
        at('fajr', 30),
        title(lang, 'Morning remembrance', 'أذكار الصباح'),
        compose(lang, morning.arabic, morning.meaning, morning.reference),
      );
      add(
        `evening:${date}`,
        at('maghrib', 30),
        title(lang, 'Evening remembrance', 'أذكار المساء'),
        compose(lang, evening.arabic, evening.meaning, evening.reference),
      );
    }
    if (config.quran) {
      const rows = quranPortion(progress, date, config.quranVerses);
      const ref = portionReference(rows);
      const name = chapters[rows[0].surah - 1]?.name ?? '';
      add(
        `quran:${date}`,
        at('fajr', 45),
        title(lang, `Daily Quran · ${ref}`, `ورد اليوم · ${name} ${ref}`),
        compose(
          lang,
          rows.map(v => `${v.arabic} ﴿${v.ayah}﴾`).join('\n'),
          rows.map(v => `(${v.ayah}) ${v.english}`).join(' '),
          `Quran ${ref} · Tanzil text, Pickthall meaning`,
        ),
      );
    }
    if (config.friday && DateTime.fromISO(date).weekday === 5)
      add(
        `friday:${date}`,
        at('dhuhr', -60),
        title(lang, 'Friday · Jumuah today', 'الجمعة · صلاة الجمعة اليوم'),
        lang === 'ar'
          ? 'خصص وقتًا للقرآن واستعد لصلاة الجمعة. تحقق من موعد الجمعة في مسجدك؛ هذا التذكير يتبع وقت الظهر المحسوب.'
          : FRIDAY,
      );
  }
  return items.sort((a, b) => a.at - b.at);
}

export async function loadAutopilot(): Promise<Autopilot> {
  return { ...defaultAutopilot, ...((await cached<Partial<Autopilot>>('autopilot')) ?? {}) };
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
    let progress = await cached<QuranProgress>('autopilot.quran');
    if (!progress) {
      progress = {
        anchorDate: DateTime.now().setZone(prayer?.timezone ?? 'local').toISODate()!,
        anchorIndex: 0,
      };
      await saveCache('autopilot.quran', progress);
    }
    const items = worshipPlan(config, prayer, new Date(), progress);
    await Native.autopilotApply('worship', JSON.stringify(items));
  })().finally(() => {
    running = null;
  });
  return running;
}

export async function saveAutopilot(value: Autopilot) {
  await saveCache('autopilot', value);
  await refreshAutopilot();
}

/** Restart the daily Quran portion at a chosen verse (index into the bundled mushaf order). */
export async function setQuranStart(surah: number, ayah: number) {
  const index = verses.findIndex(v => v.surah === surah && v.ayah === ayah);
  if (index < 0) throw new Error('Choose a valid chapter and verse');
  const settings = await cached<any>('/settings');
  await saveCache('autopilot.quran', {
    anchorDate: DateTime.now().setZone(settings?.prayer?.timezone ?? 'local').toISODate()!,
    anchorIndex: index,
  });
  await refreshAutopilot();
}
