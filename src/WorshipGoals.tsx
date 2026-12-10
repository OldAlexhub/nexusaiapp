import React from 'react';
import { Alert } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { read } from './services';
import { startCompanion } from './companion';
import { Card, Title, Body, Button, useT } from './ui';
export function WorshipGoals({ navigation }: any) {
  const t = useT(),
    q = useQuery({
      queryKey: ['worship-goals'],
      queryFn: () => read('/records?kind=worship_goal&limit=100'),
    });
  return (
    <>
      {q.data?.items
        .filter(
          (v: any) => !['archived', 'completed', 'rejected'].includes(v.status),
        )
        .map((v: any) => (
          <Card key={v.id}>
            <Title>{v.title}</Title>
            <Body>{v.content}</Body>
            <Button
              secondary
              title={t('Continue my practice', 'تابع مراجعتي')}
              onPress={() =>
                navigation.navigate(
                  v.data.surah ? 'Quran' : 'SavedDetail',
                  v.data.surah ? { goal: v } : { id: v.id },
                )
              }
            />
          </Card>
        ))}
      <Button
        secondary
        title={t('Help me memorize Quran', 'ساعدني في حفظ القرآن')}
        onPress={async () => {
          try {
            await startCompanion(
              'Gather my Quran goals and actual practice logs. Help me choose a manageable memorization or review goal. Use surah, fromAyah and toAyah fields; create a worship goal after I choose the passage. Use the sourced Quran reader for exact verses and never generate Quran text.',
            );
            navigation.navigate('Main', { screen: 'Companion' });
          } catch (e: any) {
            Alert.alert('Nexus', e.message);
          }
        }}
      />
    </>
  );
}
