import React, { useState, useEffect, useRef } from 'react';
import { View, Text, FlatList, Pressable, Alert, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import data from './generated/quran.json';
import { Native, cached, saveCache } from './native';
import { read, saveRecord } from './services';
import {
  Heading,
  Card,
  Body,
  Button,
  Title,
  Input,
  Sheet,
  useColors,
  useT,
} from './ui';
export function QuranScreen({ route }: any) {
  const goal = route.params?.goal;
  const t = useT(),
    c = useColors(),
    cache = useQueryClient(),
    [chapter, setChapter] = useState(1),
    [choose, setChoose] = useState(false),
    [search, setSearch] = useState(''),
    [hide, setHide] = useState(false),
    [meaning, setMeaning] = useState(true),
    [ready, setReady] = useState(false),
    [start, setStart] = useState(1),
    list = useRef<FlatList>(null);
  const bookmarks = useQuery({
    queryKey: ['quran-bookmarks'],
    queryFn: () => read('/records?kind=bookmark&limit=100'),
  });
  useEffect(() => {
    cached<any>('quran-cursor').then(v => {
      if (goal?.data.surah) {
        setChapter(goal.data.surah);
        setStart(goal.data.fromAyah ?? 1);
      } else if (v && data.chapters.some(s => s.number === v.surah)) {
        setChapter(v.surah);
        setStart(v.ayah);
      }
      setReady(true);
    });
  }, [goal?.id]);
  const verses = data.verses.filter(
    v =>
      v.surah === chapter &&
      v.ayah >= start &&
      (!goal?.data.toAyah ||
        chapter !== goal.data.surah ||
        v.ayah <= goal.data.toAyah),
  );
  const name = data.chapters[chapter - 1];
  async function mark(v: any) {
    try {
      const old = bookmarks.data?.items.find(
        (b: any) => b.data.surah === v.surah && b.data.ayah === v.ayah,
      );
      if (!old) {
        await saveRecord({
          kind: 'bookmark',
          title: `${name.name} ${v.surah}:${v.ayah}`,
          classification: 'religious',
          source: 'Tanzil Project https://tanzil.net',
          data: {
            surah: v.surah,
            ayah: v.ayah,
            reference: `Quran ${v.surah}:${v.ayah}`,
          },
        });
        cache.invalidateQueries();
      }
      Alert.alert(
        t('Bookmark saved', 'حُفظ الموضع'),
        `${name.name} ${v.surah}:${v.ayah}`,
      );
    } catch (e: any) {
      Alert.alert('Quran', e.message);
    }
  }
  async function practiced(v: any) {
    try {
      await saveRecord({
        kind: 'worship_log',
        title: `Quran practice ${v.surah}:${v.ayah}`,
        classification: 'religious',
        status: 'completed',
        source: 'owner_confirmed',
        parentId: goal?.id ?? null,
        eventAt: new Date().toISOString(),
        data: { quantity: 1 },
      });
      Alert.alert(
        t('Practice recorded', 'سُجلت المراجعة'),
        `${name.name} ${v.surah}:${v.ayah}`,
      );
    } catch (e: any) {
      Alert.alert('Quran', e.message);
    }
  }
  const cursor = useRef(({ viewableItems }: any) => {
    const v = viewableItems.find((x: any) => x.item)?.item;
    if (v) void saveCache('quran-cursor', { surah: v.surah, ayah: v.ayah });
  }).current;
  return (
    <SafeAreaView
      edges={['left', 'right', 'bottom']}
      style={{ flex: 1, backgroundColor: c.bg }}
    >
      {ready && (
        <FlatList
          ref={list}
          data={verses}
          keyExtractor={v => `${v.surah}:${v.ayah}`}
          onViewableItemsChanged={cursor}
          viewabilityConfig={{ itemVisiblePercentThreshold: 35 }}
          contentContainerStyle={{
            padding: 22,
            paddingBottom: 40,
            maxWidth: 760,
            width: '100%',
            alignSelf: 'center',
          }}
          ListHeaderComponent={
            <>
              <Heading
                title={name.name}
                subtitle={t(
                  'Your reading, wherever you left it.',
                  'قراءتك من حيث توقفت.',
                )}
              />
              <Button
                secondary
                title={t('Chapters & bookmarks', 'السور والمواضع المحفوظة')}
                onPress={() => setChoose(true)}
              />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                <Button
                  secondary
                  title={
                    hide
                      ? t('Reveal verses', 'أظهر الآيات')
                      : t('Practice recall', 'تدرب على الحفظ')
                  }
                  onPress={() => setHide(!hide)}
                />
                <Button
                  secondary
                  title={
                    meaning
                      ? t('Hide meaning', 'أخف المعنى')
                      : t('Show meaning', 'أظهر المعنى')
                  }
                  onPress={() => setMeaning(!meaning)}
                />
              </View>
              {start > 1 && (
                <Button
                  secondary
                  title={t('Read from the beginning', 'اقرأ من بداية السورة')}
                  onPress={() => setStart(1)}
                />
              )}
              <Body muted>
                {t(
                  'Arabic: Tanzil Project · English: Pickthall',
                  'العربية: مشروع تنزيل · الإنجليزية: بكتال',
                )}
              </Body>
            </>
          }
          renderItem={({ item: v }) => (
            <Card>
              <Body muted>
                {v.surah}:{v.ayah}
              </Body>
              {hide ? (
                <Button
                  secondary
                  title={t('Reveal for checking', 'أظهر للتحقق')}
                  onPress={() => setHide(false)}
                />
              ) : (
                <Text
                  selectable
                  style={{
                    color: c.text,
                    fontSize: 27,
                    lineHeight: 49,
                    textAlign: 'right',
                    writingDirection: 'rtl',
                    marginVertical: 14,
                  }}
                >
                  {v.arabic}
                </Text>
              )}
              {meaning && !hide && <Body>{v.english}</Body>}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                <Button
                  secondary
                  title={t('Bookmark', 'احفظ الموضع')}
                  onPress={() => mark(v)}
                />
                <Button
                  secondary
                  title={t('I practised this', 'راجعت هذه الآية')}
                  onPress={() => practiced(v)}
                />
              </View>
            </Card>
          )}
          ListFooterComponent={
            <>
              <Button
                secondary
                title={t('Next chapter', 'السورة التالية')}
                disabled={chapter === 114}
                onPress={() => {
                  setChapter(chapter + 1);
                  setStart(1);
                  setHide(false);
                  list.current?.scrollToOffset({ offset: 0 });
                }}
              />
              <Button
                secondary
                title="Tanzil Project · source & updates ↗"
                onPress={() => Linking.openURL('https://tanzil.net')}
              />
              <Body muted style={{ fontSize: 12 }}>
                {data.translationNotice}
              </Body>
            </>
          }
        />
      )}
      <Sheet
        visible={choose}
        title={t('Find your place', 'اختر موضعك')}
        onClose={() => setChoose(false)}
      >
        <Input
          label={t('Chapter name or number', 'اسم السورة أو رقمها')}
          value={search}
          onChangeText={setSearch}
        />
        {bookmarks.data?.items.map((v: any) => (
          <Button
            key={v.id}
            secondary
            title={`☆ ${v.title}`}
            onPress={() => {
              setChapter(v.data.surah);
              setStart(v.data.ayah);
              setChoose(false);
              list.current?.scrollToOffset({ offset: 0 });
            }}
          />
        ))}
        {data.chapters
          .filter(
            v =>
              !search || v.name.includes(search) || String(v.number) === search,
          )
          .map(v => (
            <Button
              key={v.number}
              secondary
              title={`${v.number}. ${v.name} · ${v.count}`}
              onPress={() => {
                setChapter(v.number);
                setStart(1);
                setChoose(false);
                list.current?.scrollToOffset({ offset: 0 });
              }}
            />
          ))}
      </Sheet>
    </SafeAreaView>
  );
}
