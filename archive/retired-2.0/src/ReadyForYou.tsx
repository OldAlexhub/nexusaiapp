import React from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { read } from './services';
import { Card, Title, Body, Button, useT } from './ui';
export function ReadyForYou({ navigation }: any) {
  const t = useT(),
    q = useQuery({
      queryKey: ['life-overview'],
      queryFn: () => read('/companion/overview'),
    }),
    d = q.data;
  const lesson = d?.subjects.find((s: any) => s.next),
    project = d?.projects.find((p: any) => p.nextAction),
    family = d?.family?.[0];
  if (!lesson && !project && !family) return null;
  return (
    <View style={{ marginTop: 14 }}>
      <Title>{t('Ready for you', 'جاهز لك')}</Title>
      {lesson && (
        <Card>
          <Body muted>{t('A little learning', 'قليل من التعلم')}</Body>
          <Title>{lesson.next.title}</Title>
          <Button
            secondary
            title={t('Continue my lesson', 'تابع درسي')}
            onPress={() =>
              navigation.navigate('SavedDetail', { id: lesson.next.id })
            }
          />
        </Card>
      )}
      {project && (
        <Card>
          <Title>{project.title}</Title>
          <Body>{project.nextAction}</Body>
          <Button
            secondary
            title={t('Pick up where I stopped', 'تابع من حيث توقفت')}
            onPress={() =>
              navigation.navigate('SavedDetail', { id: project.id })
            }
          />
        </Card>
      )}
      {family && (
        <Card>
          <Title>{family.title}</Title>
          <Button
            secondary
            title={t('View family plan', 'افتح خطة العائلة')}
            onPress={() =>
              navigation.navigate('SavedDetail', { id: family.id })
            }
          />
        </Card>
      )}
      <Button
        secondary
        title={t('My learning & reviews', 'تعلمي ومراجعاتي')}
        onPress={() => navigation.navigate('Learning')}
      />
      <Button
        secondary
        title={t('My progress & reports', 'تقدمي وتقاريري')}
        onPress={() => navigation.navigate('Reports')}
      />
    </View>
  );
}
