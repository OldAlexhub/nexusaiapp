import quran from './generated/quran.json';
const verse = (surah: number, from: number, to = from) =>
  quran.verses.filter(v => v.surah === surah && v.ayah >= from && v.ayah <= to);
const entry = (
  category: string,
  title: string,
  surah: number,
  from: number,
  to = from,
) => {
  const rows = verse(surah, from, to);
  return {
    category,
    title,
    arabic: rows.map(v => v.arabic).join('\n'),
    meaning: rows.map(v => v.english).join(' '),
    reference: `Quran ${surah}:${from}${to !== from ? `–${to}` : ''}`,
    url: `https://tanzil.net/#${surah}:${from}`,
    note: 'Quran selection by theme; no special time or repetition is prescribed by this label.',
  };
};
export const collection = [
  entry('Knowledge', 'For knowledge', 20, 114),
  entry('Family', 'For family', 25, 74),
  entry('Forgiveness', 'For mercy and forgiveness', 23, 118),
  entry('Gratitude', 'For gratitude', 27, 19),
  entry('Patience', 'For patience', 2, 250),
  entry('Guidance', 'For a steadfast heart', 3, 8),
  entry('Goodness', 'For good in this life and the next', 2, 201),
  entry('Family', 'For parents and believers', 14, 41),
  entry('Travel', 'Remembering Allah while travelling', 43, 13, 14),
  entry('Protection', 'Seeking refuge', 113, 1, 5),
  ...['Morning', 'Evening'].map(category => ({
    category,
    title: `${category} remembrance`,
    arabic: [112, 113, 114]
      .flatMap(s => verse(s, 1, 6).map(v => v.arabic))
      .join('\n'),
    meaning:
      'Recite Al-Ikhlas, Al-Falaq and An-Nas three times in the morning and evening.',
    reference: 'Abu Dawud 5082 · Quran 112–114',
    url: 'https://sunnah.com/abudawud:5082',
    note: 'Hasan, as graded by Al-Albani on the linked source. Arabic Quran text: Tanzil Project.',
  })),
  {
    category: 'Sleep',
    title: 'Before sleeping',
    arabic: 'بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا',
    meaning: 'In Your name, Allah, I die and live.',
    reference: 'Sahih al-Bukhari 6324',
    url: 'https://sunnah.com/bukhari:6324',
    note: 'Sahih al-Bukhari. English is a brief meaning.',
  },
  {
    category: 'Waking',
    title: 'When waking',
    arabic:
      'الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا، وَإِلَيْهِ النُّشُورُ',
    meaning:
      'Praise Allah who restored our life after sleep; to Him we return.',
    reference: 'Sahih al-Bukhari 6324',
    url: 'https://sunnah.com/bukhari:6324',
    note: 'Sahih al-Bukhari. English is a brief meaning.',
  },
  {
    category: 'Home',
    title: 'When leaving home',
    arabic:
      'بِسْمِ اللَّهِ تَوَكَّلْتُ عَلَى اللَّهِ لاَ حَوْلَ وَلاَ قُوَّةَ إِلاَّ بِاللَّهِ',
    meaning:
      'In Allah’s name; I rely on Him. Strength and power come only through Him.',
    reference: 'Abu Dawud 5095',
    url: 'https://sunnah.com/abudawud:5095',
    note: 'Sahih, as graded by Al-Albani on the linked source. English is a brief meaning.',
  },
  {
    category: 'Meals',
    title: 'Before eating',
    arabic: 'بِسْمِ اللَّهِ',
    meaning:
      'Begin in Allah’s name. Eat with the right hand and from what is near you.',
    reference: 'Sahih al-Bukhari 5376',
    url: 'https://sunnah.com/bukhari:5376',
    note: 'Sahih al-Bukhari instructs mentioning Allah’s name. English is a brief summary.',
  },
];
