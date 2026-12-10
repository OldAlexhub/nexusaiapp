import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, Linking, Alert } from 'react-native';
import { collection } from './Supplications';
import { request } from './services';
import { startCompanion } from './companion';
import { WorshipGoals } from './WorshipGoals';
import { cached, saveCache } from './native';
import {
  Page,
  Heading,
  Card,
  Title,
  Body,
  Button,
  useColors,
  useT,
  Select,
} from './ui';

export const supplications = [
  {
    title: 'For knowledge',
    arabic: 'رَبِّ زِدْنِي عِلْمًا',
    meaning: 'My Lord, increase me in knowledge.',
    reference: 'Quran 20:114',
    url: 'https://quran.com/20/114',
  },
  {
    title: 'For goodness in this life and the next',
    arabic:
      'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ',
    meaning:
      'Our Lord, grant us good in this life and the next, and protect us from the punishment of the Fire.',
    reference: 'Quran 2:201',
    url: 'https://quran.com/2/201',
  },
];
const dhikr = [
  { arabic: 'سُبْحَانَ اللَّهِ', meaning: 'Glory be to Allah', count: 33 },
  { arabic: 'الْحَمْدُ لِلَّهِ', meaning: 'Praise be to Allah', count: 33 },
  { arabic: 'اللَّهُ أَكْبَرُ', meaning: 'Allah is greatest', count: 33 },
  {
    arabic:
      'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
    meaning:
      'There is no god but Allah alone, with no partner. His is sovereignty and praise, and He has power over everything.',
    count: 1,
  },
];
export function DuaaCard({ onOpen }: { onOpen: () => void }) {
  const t = useT(),
    c = useColors();
  const duaa = supplications[new Date().getDate() % supplications.length];
  return (
    <Card>
      <Body muted>{t('A moment of remembrance', 'لحظة ذكر')}</Body>
      <Text
        style={{
          fontSize: 25,
          lineHeight: 43,
          color: c.text,
          textAlign: 'right',
          writingDirection: 'rtl',
          marginVertical: 12,
        }}
      >
        {duaa.arabic}
      </Text>
      <Body>{duaa.meaning}</Body>
      <Body muted style={{ fontSize: 12, marginTop: 10 }}>
        {duaa.reference}
      </Body>
      <Button
        title={t('Duaa & dhikr', 'الدعاء والذكر')}
        secondary
        onPress={onOpen}
      />
    </Card>
  );
}
export function WorshipScreen({ navigation }: any) {
  const c = useColors(),
    t = useT(),
    [count, setCount] = useState(0),
    [loaded, setLoaded] = useState(false),
    [category, setCategory] = useState('Morning');
  useEffect(() => {
    cached<number>('dhikr-counter').then(n => {
      setCount(Math.min(100, n ?? 0));
      setLoaded(true);
    });
  }, []);
  function update(n: number) {
    setCount(n);
    void saveCache('dhikr-counter', n);
  }
  const index = Math.min(3, Math.floor(count / 33)),
    current = dhikr[index],
    within = count === 100 ? 1 : count - index * 33;
  return (
    <Page>
      <Heading
        title={t('Duaa & dhikr', 'الدعاء والذكر')}
        subtitle={t(
          'A quiet moment, wherever you are.',
          'لحظة هادئة، أينما كنت.',
        )}
      />
      <Card>
        <Title>{t('Remembrance after prayer', 'الذكر بعد الصلاة')}</Title>
        <Text
          style={{
            fontSize: 30,
            lineHeight: 48,
            color: c.text,
            textAlign: 'center',
            writingDirection: 'rtl',
            marginVertical: 22,
          }}
        >
          {current.arabic}
        </Text>
        <Body style={{ textAlign: 'center' }}>{current.meaning}</Body>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(
            `Count remembrance, ${within} of ${current.count}`,
            `عد الذكر ${within} من ${current.count}`,
          )}
          disabled={!loaded || count === 100}
          onPress={() => update(Math.min(100, count + 1))}
          style={{
            alignSelf: 'center',
            width: 148,
            minHeight: 148,
            borderRadius: 74,
            backgroundColor: c.soft,
            justifyContent: 'center',
            alignItems: 'center',
            marginVertical: 22,
            padding: 16,
          }}
        >
          <Text style={{ fontSize: 38, color: c.primary, fontWeight: '600' }}>
            {within}
            <Text style={{ fontSize: 16 }}> / {current.count}</Text>
          </Text>
          <Body muted>
            {count === 100
              ? t('Complete', 'اكتمل')
              : t('Tap to count', 'اضغط للعد')}
          </Body>
        </Pressable>
        <Body muted style={{ textAlign: 'center' }}>
          {count} / 100
        </Body>
        <Button
          title={t('Start again', 'ابدأ من جديد')}
          secondary
          onPress={() => update(0)}
        />
        <Button
          title="Sahih Muslim 597a ↗"
          secondary
          onPress={() => Linking.openURL('https://sunnah.com/muslim:597a')}
        />
      </Card>
      <Button
        title={t('Continue Quran reading', 'تابع قراءة القرآن')}
        onPress={() => navigation.navigate('Quran')}
      />
      <WorshipGoals navigation={navigation} />
      <Button
        secondary
        title={t('Morning & evening reminders', 'تذكير أذكار الصباح والمساء')}
        onPress={() =>
          request('/worship/routines', { preset: 'daily' })
            .then(() =>
              Alert.alert(
                'Nexus',
                t(
                  'Reminders now follow Fajr and Maghrib at your prayer location. Manage or pause them in Reminders.',
                  'تتبع التذكيرات الآن الفجر والمغرب في موقع الصلاة. يمكنك إيقافها من التذكيرات.',
                ),
              ),
            )
            .catch(e => Alert.alert('Nexus', e.message))
        }
      />
      <Button
        secondary
        title={t('Friday routine', 'روتين الجمعة')}
        onPress={() =>
          request('/worship/routines', { preset: 'friday' })
            .then(() =>
              Alert.alert(
                'Nexus',
                t(
                  'Friday reading and preparation reminders saved. Your mosque’s Jumuah time remains separate from calculated Dhuhr.',
                  'حُفظت تذكيرات القراءة والاستعداد للجمعة. وقت جمعة المسجد مستقل عن الظهر المحسوب.',
                ),
              ),
            )
            .catch(e => Alert.alert('Nexus', e.message))
        }
      />
      <Button
        secondary
        title={t('Prepare my Ramadan & Quran plan', 'جهز خطة رمضان والقرآن')}
        onPress={async () => {
          try {
            await startCompanion(
              'Prepare a personal Ramadan and Quran plan. Gather my prayer location, existing worship goals and available time. Verify dates for my location or ask which local announcement I follow. Use date-bounded prayer-relative reminders for suhoor and iftar only after dates are confirmed; never claim calculated dates prove a local moon sighting.',
            );
            navigation.navigate('Main', { screen: 'Companion' });
          } catch (e: any) {
            Alert.alert('Nexus', e.message);
          }
        }}
      />
      <Select
        label={t('A remembrance for this moment', 'ذكر لهذه اللحظة')}
        value={category}
        onChange={setCategory}
        options={[...new Set(collection.map(v => v.category))].map(v => ({
          label: v,
          value: v,
        }))}
      />
      {collection
        .filter(v => v.category === category)
        .map(v => (
          <Card key={v.reference}>
            <Title>{v.title}</Title>
            <Text
              selectable
              style={{
                fontSize: 25,
                lineHeight: 43,
                color: c.text,
                textAlign: 'right',
                writingDirection: 'rtl',
                marginVertical: 16,
              }}
            >
              {v.arabic}
            </Text>
            <Body>{v.meaning}</Body>
            <Body muted style={{ fontSize: 12, marginTop: 10 }}>
              {v.note}
            </Body>
            <Button
              title={`${v.reference} ↗`}
              secondary
              onPress={() => Linking.openURL(v.url)}
            />
          </Card>
        ))}
      <Body muted style={{ fontSize: 12 }}>
        {t(
          'Arabic from the cited sources. English meanings are brief paraphrases. This collection and your counter work offline.',
          'النص العربي من المصادر المذكورة. المعاني الإنجليزية مختصرة. تعمل المجموعة والعداد دون إنترنت.',
        )}
      </Body>
    </Page>
  );
}
