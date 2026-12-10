import React, { useState } from 'react';
import { View, Text, Pressable, Alert } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { read, request } from './services';
import { Native } from './native';
import { startCompanion } from './companion';
import {
  Page,
  Heading,
  Title,
  Body,
  Card,
  Button,
  ErrorBox,
  useColors,
  useT,
} from './ui';
import { Reading } from './Reading';
import { Speech } from './Speech';

export function LearningScreen({ navigation }: any) {
  const t = useT(),
    c = useColors(),
    query = useQuery({
      queryKey: ['life-overview'],
      queryFn: () => read('/companion/overview'),
    });
  const ask = async () => {
    await startCompanion(
      'Gather my learning goals, unfinished lessons and recent practice feedback. Choose the next useful five-minute lesson, explain why it helps and prepare it if missing.',
    );
    navigation.navigate('Main', { screen: 'Companion' });
  };
  return (
    <Page>
      <Heading
        title={t('A little further, every day.', 'خطوة للأمام كل يوم.')}
        subtitle={t(
          'Your next lesson and reviews, chosen from where you left off.',
          'درسك التالي ومراجعاتك من حيث توقفت.',
        )}
      />
      <Button
        title={t(
          'Prepare my next learning step',
          'جهز خطوتي التعليمية التالية',
        )}
        onPress={() => ask().catch(e => Alert.alert('Learning', e.message))}
      />
      <ErrorBox error={query.error} />
      {query.data?.dueCardCount > 0 && (
        <Card>
          <Title>
            {query.data.dueCardCount}{' '}
            {t('cards ready to review', 'بطاقات جاهزة للمراجعة')}
          </Title>
          <Button
            title={t('Start a quick review', 'ابدأ مراجعة سريعة')}
            onPress={() =>
              navigation.navigate('Review', {
                ids: query.data.dueCards.map((v: any) => v.id),
              })
            }
          />
        </Card>
      )}
      {query.data?.subjects.map((s: any) => (
        <Card key={s.id}>
          <Title>{s.title}</Title>
          <Body muted>
            {s.completed} / {s.total} {t('lessons completed', 'دروس مكتملة')} ·{' '}
            {s.weeklyMinutes} / {s.weeklyGoal}{' '}
            {t('minutes this week', 'دقائق هذا الأسبوع')}
          </Body>
          <View
            style={{
              height: 6,
              backgroundColor: c.soft,
              borderRadius: 3,
              marginVertical: 12,
            }}
          >
            <View
              style={{
                height: 6,
                borderRadius: 3,
                backgroundColor: c.primary,
                width: `${Math.min(
                  100,
                  (100 * s.weeklyMinutes) / Math.max(1, s.weeklyGoal),
                )}%`,
              }}
            />
          </View>
          {s.weakAreas.length > 0 && (
            <Body>
              {t('Practice focus', 'ركز في المراجعة')}:{' '}
              {s.weakAreas.join(' · ')}
            </Body>
          )}
          <Button
            secondary
            title={
              s.next
                ? `${t('Continue', 'تابع')}: ${s.next.title}`
                : t('Open learning path', 'افتح مسار التعلم')
            }
            onPress={() =>
              navigation.navigate('SavedDetail', { id: s.next?.id ?? s.id })
            }
          />
        </Card>
      ))}
    </Page>
  );
}
export function ReviewScreen({ route, navigation }: any) {
  const ids: string[] = route.params?.ids ?? [],
    [index, setIndex] = useState(0),
    [reveal, setReveal] = useState(false),
    [busy, setBusy] = useState(false),
    t = useT(),
    cache = useQueryClient();
  const q = useQuery({
    queryKey: ['review-card', ids[index]],
    queryFn: () => read(`/records/${ids[index]}`),
    enabled: !!ids[index],
  });
  async function grade(quality: number) {
    setBusy(true);
    try {
      await request(`/flashcards/${q.data.id}/review`, {
        quality,
        version: q.data.version,
      });
      setReveal(false);
      setIndex(index + 1);
      cache.invalidateQueries();
    } catch (e: any) {
      Alert.alert('Review', e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page>
      <Heading
        title={
          index >= ids.length
            ? t('A little stronger.', 'خطوة أقوى.')
            : t('Recall, then reveal.', 'تذكر ثم اكشف الإجابة.')
        }
        subtitle={`${Math.min(index + 1, ids.length)} / ${ids.length}`}
      />
      <ErrorBox error={q.error} />
      {q.data && index < ids.length ? (
        <>
          <Card>
            <Title>{q.data.title}</Title>
            <Reading text={q.data.content} />
            <Speech text={q.data.content || q.data.title} />
          </Card>
          {reveal ? (
            <>
              <Card>
                <Reading text={q.data.data.answer} />
              </Card>
              <Body muted>
                {t(
                  'How did that feel? Your next review adjusts to your answer.',
                  'كيف كانت إجابتك؟ موعد المراجعة التالي يتكيف معها.',
                )}
              </Body>
              <Button
                disabled={busy}
                title={t('Again', 'مرة أخرى')}
                onPress={() => grade(1)}
              />
              <Button
                disabled={busy}
                secondary
                title={t('With effort', 'ببعض المجهود')}
                onPress={() => grade(3)}
              />
              <Button
                disabled={busy}
                secondary
                title={t('Comfortably', 'بسهولة')}
                onPress={() => grade(5)}
              />
            </>
          ) : (
            <Button
              title={t('Reveal answer', 'اكشف الإجابة')}
              onPress={() => setReveal(true)}
            />
          )}
        </>
      ) : index >= ids.length ? (
        <Button
          title={t('Back to learning', 'العودة للتعلم')}
          onPress={() => navigation.goBack()}
        />
      ) : null}
    </Page>
  );
}
export function LessonPractice({
  record,
  ask,
}: {
  record: any;
  ask: (prompt: string) => Promise<void>;
}) {
  const quiz = record.data.quiz ?? [],
    [answers, setAnswers] = useState<number[]>([]),
    [result, setResult] = useState<any>(null),
    [busy, setBusy] = useState(false),
    t = useT(),
    c = useColors(),
    cache = useQueryClient();
  async function grade() {
    setBusy(true);
    try {
      setResult(
        await request(`/academy/lessons/${record.id}/quiz`, {
          attemptId: await Native.uuid(),
          version: record.version,
          answers,
        }),
      );
      cache.invalidateQueries();
    } catch (e: any) {
      Alert.alert('Practice', e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!quiz.length) return null;
  return (
    <Card>
      <Title>{t('Check your understanding', 'اختبر فهمك')}</Title>
      <Body muted>
        {t(
          'Practice against the saved lesson’s answer key. Review its sources if something seems wrong.',
          'تدرب وفق إجابات الدرس المحفوظة وراجع مصادره عند الشك.',
        )}
      </Body>
      {quiz.map((q: any, i: number) => (
        <View key={i} style={{ marginTop: 20, gap: 8 }}>
          <Body>
            {i + 1}. {q.prompt}
          </Body>
          {q.options.map((option: string, j: number) => (
            <Pressable
              key={j}
              disabled={!!result}
              accessibilityRole="radio"
              accessibilityState={{ selected: answers[i] === j }}
              onPress={() =>
                setAnswers(a => {
                  const next = [...a];
                  next[i] = j;
                  return next;
                })
              }
              style={{
                padding: 14,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: answers[i] === j ? c.primary : c.border,
                backgroundColor: answers[i] === j ? c.soft : c.surface,
              }}
            >
              <Body>{option}</Body>
            </Pressable>
          ))}
        </View>
      ))}
      {result ? (
        <>
          <Title>{result.data.score}%</Title>
          <Reading text={result.data.feedback} />
          <Button
            secondary
            title={t('Adapt my next exercise', 'كيّف تدريبي التالي')}
            onPress={() =>
              ask(
                'Use my latest saved practice assessment. Explain my mistakes and prepare a focused follow-up exercise or lesson for my weak areas. Do not repeat what I already understand.',
              ).catch(e => Alert.alert('Learning', e.message))
            }
          />
        </>
      ) : (
        <Button
          busy={busy}
          disabled={
            !quiz.every((_: any, i: number) => Number.isInteger(answers[i]))
          }
          title={t('Check my answers', 'راجع إجاباتي')}
          onPress={grade}
        />
      )}
    </Card>
  );
}
export function LessonVisual({ visual }: { visual: any }) {
  const c = useColors();
  if (!visual?.items?.length) return null;
  const max = Math.max(
    1,
    ...visual.items.map((v: any) => Math.abs(v.value ?? 0)),
  );
  return (
    <Card>
      <Title>{visual.title}</Title>
      {visual.items.map((v: any, i: number) => (
        <View key={i} style={{ marginTop: 14 }}>
          <Body>
            {visual.type === 'steps' ? `${i + 1}. ` : ''}
            {v.label}
            {typeof v.value === 'number' ? ` · ${v.value}` : ''}
          </Body>
          {visual.type === 'bars' && (
            <View
              style={{
                height: 10,
                backgroundColor: c.soft,
                borderRadius: 5,
                marginTop: 8,
              }}
            >
              <View
                style={{
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: c.primary,
                  width: `${(Math.abs(v.value ?? 0) / max) * 100}%`,
                }}
              />
            </View>
          )}
          {v.detail && <Body muted>{v.detail}</Body>}
        </View>
      ))}
    </Card>
  );
}
