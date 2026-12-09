import quran from './generated/quran.json';

/**
 * Rotating remembrance (dhikr and du'a) for Autopilot. Every text is a Quran passage taken verbatim
 * from the bundled Tanzil text with Pickthall's meaning; only the short theme labels are ours.
 * References were checked against the bundled data (see __tests__/autopilot.test.ts).
 * Al-Ikhlas, Al-Falaq and An-Nas are left out: morning and evening remembrance already carry them.
 */
const POOL: [number, number, number, string, string][] = [
  [1, 1, 7, 'Al-Fatihah', 'الفاتحة'],
  [2, 127, 127, 'Asking Allah to accept our deeds', 'دعاء بقبول العمل'],
  [2, 128, 128, 'For submission and repentance', 'دعاء بالإسلام والتوبة'],
  [2, 152, 152, 'Remember Me, I will remember you', 'فاذكروني أذكركم'],
  [2, 155, 157, 'Patience in hardship', 'الصبر عند المصيبة'],
  [2, 186, 186, 'Allah is near and answers', 'إن الله قريب يجيب الدعاء'],
  [2, 201, 201, 'Good in this life and the next', 'حسنة الدنيا والآخرة'],
  [2, 250, 250, 'For patience and steadfastness', 'دعاء بالصبر والثبات'],
  [2, 255, 255, 'Ayat al-Kursi', 'آية الكرسي'],
  [2, 285, 286, 'The close of Al-Baqarah', 'خواتيم سورة البقرة'],
  [3, 8, 8, 'For a steadfast heart', 'دعاء بثبات القلب'],
  [3, 9, 9, 'Certainty of the Day of Gathering', 'اليقين بيوم الجمع'],
  [3, 16, 16, 'For forgiveness and protection from the Fire', 'دعاء بالمغفرة والوقاية من النار'],
  [3, 26, 27, 'Owner of all sovereignty', 'اللهم مالك الملك'],
  [3, 38, 38, 'For righteous children', 'دعاء بالذرية الطيبة'],
  [3, 53, 53, 'Affirming faith', 'دعاء بالإيمان واتباع الرسول'],
  [3, 147, 147, 'For forgiveness and firm footing', 'دعاء بالمغفرة وتثبيت الأقدام'],
  [3, 173, 173, 'Allah is sufficient for us', 'حسبنا الله ونعم الوكيل'],
  [3, 191, 194, 'Reflecting on creation', 'التفكر في خلق السماوات والأرض'],
  [7, 23, 23, 'The repentance of Adam', 'دعاء آدم بالتوبة'],
  [7, 47, 47, 'Not among the wrongdoers', 'ألا نكون مع الظالمين'],
  [7, 126, 126, 'For patience and dying in submission', 'دعاء بالصبر والوفاة على الإسلام'],
  [7, 151, 151, 'Forgiveness for oneself and family', 'دعاء موسى بالمغفرة له ولأخيه'],
  [9, 129, 129, 'Allah is sufficient for me', 'حسبي الله لا إله إلا هو'],
  [10, 85, 86, 'Trusting Allah', 'التوكل على الله'],
  [11, 47, 47, 'The prayer of Nuh for refuge and forgiveness', 'دعاء نوح بالاستعاذة والمغفرة'],
  [12, 101, 101, 'The prayer of Yusuf', 'دعاء يوسف'],
  [13, 28, 28, 'Hearts find rest in remembrance', 'بذكر الله تطمئن القلوب'],
  [14, 40, 41, 'The prayer of Ibrahim for prayer and family', 'دعاء إبراهيم بإقامة الصلاة'],
  [17, 24, 24, 'Mercy for parents', 'رب ارحمهما'],
  [17, 80, 80, 'For truthful beginnings and endings', 'دعاء بمدخل صدق ومخرج صدق'],
  [17, 111, 111, 'Praise and glorification', 'الحمد والتكبير'],
  [18, 10, 10, 'For mercy and right guidance', 'دعاء أصحاب الكهف'],
  [20, 25, 28, 'For an open heart and an eased task', 'رب اشرح لي صدري'],
  [20, 114, 114, 'For knowledge', 'رب زدني علمًا'],
  [21, 83, 83, 'The prayer of Ayyub', 'دعاء أيوب'],
  [21, 87, 87, 'The prayer of Yunus', 'دعاء ذي النون'],
  [21, 89, 89, 'The prayer of Zakariya', 'دعاء زكريا'],
  [23, 29, 29, 'For a blessed landing place', 'رب أنزلني منزلًا مباركًا'],
  [23, 97, 98, 'Refuge from the whispers of devils', 'الاستعاذة من همزات الشياطين'],
  [23, 109, 109, 'For forgiveness and mercy', 'دعاء بالمغفرة والرحمة'],
  [23, 118, 118, 'Forgive and have mercy', 'رب اغفر وارحم'],
  [25, 65, 66, 'Protection from Hell', 'دعاء بصرف عذاب جهنم'],
  [25, 74, 74, 'For a family that brings joy', 'قرة أعين من الأزواج والذرية'],
  [26, 83, 85, 'The prayer of Ibrahim for wisdom', 'دعاء إبراهيم بالحكمة'],
  [27, 19, 19, 'For gratitude', 'دعاء بالشكر'],
  [28, 16, 16, 'Admitting wrong and seeking forgiveness', 'رب إني ظلمت نفسي'],
  [28, 24, 24, "In need of Allah's good", 'رب إني لما أنزلت إلي من خير فقير'],
  [30, 17, 18, 'Glorifying Allah evening and morning', 'التسبيح في المساء والصباح'],
  [33, 41, 42, 'Remember Allah much', 'اذكروا الله ذكرًا كثيرًا'],
  [33, 56, 56, 'Blessings upon the Prophet', 'الصلاة على النبي ﷺ'],
  [37, 100, 100, 'For righteous offspring', 'رب هب لي من الصالحين'],
  [39, 53, 53, "Never despair of Allah's mercy", 'لا تقنطوا من رحمة الله'],
  [40, 7, 9, "The angels' prayer for believers", 'دعاء الملائكة للمؤمنين'],
  [40, 60, 60, 'Call on Me, I will answer', 'ادعوني أستجب لكم'],
  [46, 15, 15, 'Gratitude for parents and blessings', 'دعاء الشكر وصلاح الذرية'],
  [59, 10, 10, 'For those who came before us', 'دعاء للمؤمنين السابقين'],
  [59, 22, 24, 'The Names of Allah', 'أسماء الله الحسنى'],
  [60, 5, 5, 'Not a trial for others', 'ربنا لا تجعلنا فتنة'],
  [65, 3, 3, 'Reliance on Allah', 'ومن يتوكل على الله فهو حسبه'],
  [66, 8, 8, 'Sincere repentance', 'التوبة النصوح'],
  [71, 28, 28, 'The prayer of Nuh for parents', 'دعاء نوح لوالديه وللمؤمنين'],
  [94, 5, 6, 'With hardship comes ease', 'إن مع العسر يسرًا'],
];

export type Remembrance = { key: string; title: string; titleAr: string; arabic: string; english: string; reference: string };
const verses = quran.verses as { surah: number; ayah: number; arabic: string; english: string }[];

export const remembrance: Remembrance[] = POOL.map(([surah, from, to, title, titleAr]) => {
  const rows = verses.filter(v => v.surah === surah && v.ayah >= from && v.ayah <= to);
  const ref = `${surah}:${from}${to !== from ? `–${to}` : ''}`;
  return {
    key: ref,
    title,
    titleAr,
    arabic: rows.map(v => `${v.arabic} ﴿${v.ayah}﴾`).join('\n'),
    english: rows.map(v => (rows.length > 1 ? `(${v.ayah}) ${v.english}` : v.english)).join(' '),
    reference: `Quran ${ref} · Tanzil text, Pickthall meaning`,
  };
});

/** Deterministic shuffle per cycle, so a refresh reschedules the same item in the same slot. */
/* eslint-disable no-bitwise -- seeded PRNG (mulberry32) */
const orders = new Map<number, number[]>();
function order(cycle: number): number[] {
  const hit = orders.get(cycle);
  if (hit) return hit;
  let seed = (0x9e3779b9 ^ Math.imul(cycle + 1, 0x85ebca6b)) >>> 0;
  const random = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const list = remembrance.map((_, i) => i);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  // A new cycle never starts with the item that ended the previous one.
  if (cycle > 0 && list[0] === order(cycle - 1)[list.length - 1]) [list[0], list[1]] = [list[1], list[0]];
  orders.set(cycle, list);
  return list;
}

/* eslint-enable no-bitwise */
/** The n-th remembrance in the rotation: every item appears once before any repeats. */
export function remembranceAt(position: number): Remembrance {
  const n = remembrance.length;
  const cycle = Math.floor(position / n);
  return remembrance[order(Math.max(0, cycle))[((position % n) + n) % n]];
}
