import React, { useState, useRef, useEffect } from 'react';
import { Alert, AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { read, request } from './services';
import { Button, Card, Title, Body, Sheet, Input, useT } from './ui';
import { Editor } from './Records';
import { Speech } from './Speech';
import { Reading } from './Reading';

export function RecordActions({
  record: r,
  navigation,
  ask,
}: {
  record: any;
  navigation: any;
  ask: (prompt: string) => Promise<void>;
}) {
  const t = useT(),
    cache = useQueryClient(),
    [more, setMore] = useState(false),
    [edit, setEdit] = useState(false),
    [busy, setBusy] = useState(false),
    [brief, setBrief] = useState<any>(null),
    [mergeSearch, setMergeSearch] = useState(''),
    elapsed = useRef(0),
    started = useRef<number | null>(null),
    focused = useIsFocused();
  useEffect(() => {
    const track = () => {
      if (started.current !== null)
        elapsed.current += Date.now() - started.current;
      started.current =
        focused && AppState.currentState === 'active' ? Date.now() : null;
    };
    track();
    const sub = AppState.addEventListener('change', track);
    return () => {
      sub.remove();
      if (started.current !== null)
        elapsed.current += Date.now() - started.current;
      started.current = null;
    };
  }, [focused]);
  const memories = useQuery({
    queryKey: ['merge-memories', mergeSearch],
    queryFn: () =>
      read(
        `/records?kind=memory&limit=20&q=${encodeURIComponent(mergeSearch)}`,
      ),
    enabled: more && r.kind === 'memory',
  });
  const action = async (fn: () => Promise<any>) => {
    setBusy(true);
    try {
      await fn();
      cache.invalidateQueries();
    } catch (e: any) {
      Alert.alert('Nexus', e.message);
    } finally {
      setBusy(false);
    }
  };
  const update = (status: string) =>
    request(
      `/records/${r.id}`,
      {
        version: r.version,
        record: {
          id: r.id,
          kind: r.kind,
          title: r.title,
          content: r.content,
          classification: r.classification,
          source: r.source,
          status,
          eventAt: r.event_at,
          dueAt: r.due_at,
          parentId: r.parent_id,
          data: r.data,
        },
      },
      'PUT',
    );
  const speech = [
    r.title,
    r.content,
    r.data.problem,
    r.data.intuition,
    r.data.derivation,
    r.data.examples,
    r.data.summary,
    r.data.script,
  ]
    .filter(Boolean)
    .join('\n\n');
  function finishLesson() {
    const minutes = Math.max(
      1,
      Math.min(
        180,
        Math.round(
          (elapsed.current +
            (started.current === null ? 0 : Date.now() - started.current)) /
            60000,
        ),
      ),
    );
    Alert.alert(
      t('Learning time', 'وقت التعلم'),
      `${t(
        'Save this lesson as completed and log',
        'احفظ الدرس كمكتمل وسجل',
      )} ${minutes} ${t('minutes?', 'دقائق؟')}`,
      [
        { text: t('Keep learning', 'أواصل التعلم'), style: 'cancel' },
        {
          text: t('Save', 'حفظ'),
          onPress: () =>
            action(() =>
              request(`/academy/lessons/${r.id}/complete`, {
                version: r.version,
                minutes,
              }),
            ),
        },
      ],
    );
  }
  function merge(other: any) {
    Alert.alert(
      t('Merge memories?', 'دمج الذكريات؟'),
      `${r.title}\n+ ${other.title}\n${t(
        'Both sources are retained; the source memory is archived.',
        'تُحفظ المصادر وتؤرشف الذاكرة المصدر.',
      )}`,
      [
        { text: t('Cancel', 'إلغاء'), style: 'cancel' },
        {
          text: t('Merge', 'دمج'),
          onPress: () =>
            action(async () => {
              await request(`/records/${r.id}/merge`, {
                sourceId: other.id,
                version: r.version,
                sourceVersion: other.version,
              });
              setMore(false);
            }),
        },
      ],
    );
  }
  return (
    <>
      <Speech text={speech} />
      {[
        'task',
        'action',
        'event',
        'idea',
        'milestone',
        'issue',
        'learning_session',
      ].includes(r.kind) &&
        !['completed', 'archived', 'rejected'].includes(r.status) && (
          <Button
            busy={busy}
            title={
              r.status === 'proposed'
                ? t('Make this my commitment', 'اجعل هذا التزاماً لي')
                : t('Mark completed', 'تم الإنجاز')
            }
            onPress={() =>
              action(() =>
                r.status === 'proposed'
                  ? update('confirmed')
                  : request(`/records/${r.id}/complete`, {
                      version: r.version,
                    }),
              )
            }
          />
        )}
      {r.kind === 'lesson' && r.status !== 'completed' && (
        <Button
          busy={busy}
          title={t('Finish this lesson', 'أكملت هذا الدرس')}
          onPress={finishLesson}
        />
      )}
      {r.kind === 'flashcard' && (
        <Button
          title={t('Review this card', 'راجع البطاقة')}
          onPress={() => navigation.navigate('Review', { ids: [r.id] })}
        />
      )}
      {r.kind === 'subject' && (
        <Button
          title={t('Continue my learning path', 'تابع مساري التعليمي')}
          onPress={() =>
            action(() =>
              ask(
                'Gather my lessons, completed practice sessions and assessments for this subject. Continue from where I stopped with the next lesson or a focused review. Prepare missing actual lesson content.',
              ),
            )
          }
        />
      )}
      {r.kind === 'project' && (
        <>
          {r.data.repository && (
            <Button
              secondary
              busy={busy}
              title={t('Gather repository updates', 'اجمع تحديثات المستودع')}
              onPress={() =>
                action(() =>
                  request(`/projects/${r.id}/github`, { version: r.version }),
                )
              }
            />
          )}
          {r.data.repositorySnapshot && (
            <Card>
              <Body muted>
                {t('Repository snapshot', 'لقطة المستودع')} ·{' '}
                {new Date(r.data.repositorySnapshot.fetchedAt).toLocaleString()}
              </Body>
              <Body>{r.data.repositorySnapshot.branch}</Body>
              {r.data.repositorySnapshot.commits.slice(0, 3).map((v: any) => (
                <Body key={v.sha}>{v.message}</Body>
              ))}
            </Card>
          )}
          <Button
            busy={busy}
            title={t('Where did I stop?', 'أين توقفت؟')}
            onPress={() =>
              action(async () =>
                setBrief(await read(`/projects/${r.id}/resume`)),
              )
            }
          />
          {brief && (
            <Card>
              <Title>{t('Your next step', 'خطوتك التالية')}</Title>
              <Reading
                text={
                  brief.nextAction ||
                  t(
                    'No next step saved yet. Tell Nexus where you left off.',
                    'لا توجد خطوة تالية محفوظة. أخبر Nexus أين توقفت.',
                  )
                }
              />
              {brief.session?.data.blockers && (
                <Body>{brief.session.data.blockers}</Body>
              )}
              <Button
                secondary
                title={t('Prepare my continuation', 'جهز متابعة عملي')}
                onPress={() =>
                  action(() =>
                    ask(
                      'Gather this project’s latest sessions, blockers, milestones and repository snapshot. Brief me on where I stopped and give the exact next action.',
                    ),
                  )
                }
              />
            </Card>
          )}
          <Button
            secondary
            title={t('Wrap up my work session', 'احفظ خلاصة جلسة عملي')}
            onPress={() =>
              action(() =>
                ask(
                  'Help me capture this development session. Gather what is already known, then ask what I completed, changed, decided and any blockers or branch details that are still unknown. Save only what I actually report, with an exact next action.',
                ),
              )
            }
          />
        </>
      )}
      <Button
        secondary
        title={t('More options', 'خيارات إضافية')}
        onPress={() => setMore(true)}
      />
      {more && (
        <Sheet
          visible
          title={t('Manage this saved item', 'إدارة العنصر المحفوظ')}
          onClose={() => setMore(false)}
        >
          <Button
            secondary
            title={t('Edit details', 'تعديل التفاصيل')}
            onPress={() => {
              setMore(false);
              setEdit(true);
            }}
          />
          {r.kind === 'idea' && (
            <Button
              secondary
              title={t('Not for us · remember this', 'لا يناسبنا · تذكر ذلك')}
              onPress={() =>
                action(async () => {
                  await update('rejected');
                  setMore(false);
                })
              }
            />
          )}
          <Button
            secondary
            title={t('Archive', 'أرشفة')}
            onPress={() =>
              action(async () => {
                await update('archived');
                setMore(false);
                navigation.goBack();
              })
            }
          />
          {r.kind === 'memory' && (
            <>
              <Input
                label={t('Find a memory to merge', 'ابحث عن ذاكرة لدمجها')}
                value={mergeSearch}
                onChangeText={setMergeSearch}
              />
              {memories.data?.items
                .filter(
                  (v: any) =>
                    v.id !== r.id &&
                    v.classification === r.classification &&
                    v.status !== 'archived',
                )
                .map((v: any) => (
                  <Button
                    secondary
                    key={v.id}
                    title={v.title}
                    onPress={() => merge(v)}
                  />
                ))}
            </>
          )}
          <Button
            secondary
            title={t('Delete saved item', 'حذف العنصر')}
            onPress={() =>
              Alert.alert(t('Delete this item?', 'حذف هذا العنصر؟'), r.title, [
                { text: t('Cancel', 'إلغاء'), style: 'cancel' },
                {
                  text: t('Delete', 'حذف'),
                  style: 'destructive',
                  onPress: () =>
                    action(async () => {
                      await request(
                        `/records/${r.id}`,
                        { version: r.version },
                        'DELETE',
                      );
                      setMore(false);
                      navigation.goBack();
                    }),
                },
              ])
            }
          />
        </Sheet>
      )}
      {edit && (
        <Editor kind={r.kind} record={r} onClose={() => setEdit(false)} />
      )}
    </>
  );
}
