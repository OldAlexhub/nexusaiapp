import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  Share,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Settings, Search, Glasses } from 'lucide-react-native';
import { DateTime } from 'luxon';
import { read, request } from './services';
import { Native, cached, saveCache } from './native';
import { kindLabels } from '../shared/core/forms';
import { useCompanion, sendCompanion } from './companion';
import {
  Page,
  Heading,
  Title,
  Card,
  Body,
  Button,
  Input,
  ErrorBox,
  useColors,
  useT,
} from './ui';
import { Reading } from './Reading';
import { RecordActions } from './RecordActions';
import { LessonPractice, LessonVisual } from './Learning';
import { MeetingAudio } from './MeetingAudio';
import { GlassesButton } from './Glasses';
import { queueMeeting, pendingMeetings, removeMeeting } from './meetingInbox';

export function SavedScreen({ navigation }: any) {
  const c = useColors(),
    t = useT(),
    [query, setQuery] = useState(''),
    [search, setSearch] = useState(''),
    [filter, setFilter] = useState(''),
    [offset, setOffset] = useState(0),
    [items, setItems] = useState<any[]>([]);
  useEffect(() => {
    if (query === search) return;
    const timer = setTimeout(() => {
      setSearch(query);
      setOffset(0);
      setItems([]);
    }, 300);
    return () => clearTimeout(timer);
  }, [query, search]);
  const records = useQuery({
    queryKey: ['saved', search, filter, offset],
    queryFn: () =>
      read(
        `/records?limit=40&offset=${offset}&q=${encodeURIComponent(search)}${
          filter ? `&module=${filter}` : ''
        }`,
      ),
  });
  const inbox = useQuery({
    queryKey: ['meeting-inbox'],
    queryFn: pendingMeetings,
  });
  useEffect(() => {
    if (records.data)
      setItems(old =>
        offset
          ? [
              ...old.filter(
                r => !records.data.items.some((v: any) => v.id === r.id),
              ),
              ...records.data.items,
            ]
          : records.data.items,
      );
  }, [records.data, offset]);
  return (
    <Page onRefresh={() => records.refetch()} refresh={records.isRefetching}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
        }}
      >
        <Text style={{ color: c.muted, fontSize: 12, letterSpacing: 1 }}>
          {t('YOUR PERSONAL MEMORY', 'ذاكرتك الشخصية')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Settings"
          onPress={() => navigation.navigate('Settings')}
          style={{ padding: 12 }}
        >
          <Settings size={20} color={c.muted} />
        </Pressable>
      </View>
      <Heading
        title={t('What matters, kept.', 'ما يهمك، محفوظ.')}
        subtitle={t(
          'Plans, lessons and decisions grow from your conversations.',
          'خطط ودروس وقرارات تنمو من محادثاتك.',
        )}
      />
      <Input
        label={t('Find something', 'ابحث عن شيء')}
        value={query}
        onChangeText={setQuery}
        placeholder={t(
          'A person, topic or meeting…',
          'شخص أو موضوع أو اجتماع…',
        )}
      />
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 8,
          marginBottom: 22,
        }}
      >
        {[
          ['', t('All', 'الكل')],
          ['meetings', t('Meetings', 'الاجتماعات')],
          ['academy', t('Learning', 'التعلم')],
          ['family', t('Family', 'العائلة')],
          ['memory', t('Memory', 'الذاكرة')],
          ['projects', t('Projects', 'المشاريع')],
          ['worship', t('Worship', 'العبادة')],
        ].map(([id, label]) => (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === id }}
            onPress={() => {
              setFilter(id);
              setOffset(0);
              setItems([]);
            }}
            style={{
              paddingVertical: 10,
              paddingHorizontal: 15,
              borderRadius: 20,
              backgroundColor: filter === id ? c.soft : c.surface,
              borderWidth: 1,
              borderColor: filter === id ? c.primary : c.border,
            }}
          >
            <Text
              style={{
                color: filter === id ? c.primary : c.muted,
                fontSize: 13,
                fontWeight: '600',
              }}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      <ErrorBox error={records.error} />
      {!!inbox.data?.length && (
        <Button
          title={`${t(
            'Finish saving shared meetings',
            'أكمل حفظ الاجتماعات المشتركة',
          )} (${inbox.data.length})`}
          secondary
          onPress={() =>
            navigation.navigate('MeetingImport', { shared: inbox.data![0] })
          }
        />
      )}
      {records.isLoading && <ActivityIndicator color={c.primary} />}
      {!items.length && !records.isLoading && (
        <Card>
          <Title>{t('Your life takes shape here.', 'تتضح حياتك هنا.')}</Title>
          <Body muted>
            {t(
              'Ask your companion to remember something, prepare a plan or teach you a topic. The useful results will appear here.',
              'اطلب من رفيقك حفظ شيء أو إعداد خطة أو تعليمك موضوعاً. ستجد النتائج هنا.',
            )}
          </Body>
          <Button
            title={t('Talk to Nexus', 'تحدث مع Nexus')}
            onPress={() => navigation.navigate('Companion')}
          />
        </Card>
      )}
      {items.map(r => (
        <Pressable
          key={r.id}
          accessibilityRole="button"
          onPress={() => navigation.navigate('SavedDetail', { id: r.id })}
        >
          <Card>
            <View
              style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}
            >
              <View style={{ flex: 1 }}>
                <Body muted style={{ fontSize: 11, marginBottom: 6 }}>
                  {(kindLabels as any)[r.kind] ?? r.kind}
                  {r.status === 'proposed'
                    ? t(' · needs your decision', ' · يحتاج قرارك')
                    : ''}
                </Body>
                <Title>{r.title}</Title>
                {r.content ? (
                  <Text
                    numberOfLines={2}
                    style={{
                      fontSize: 14,
                      lineHeight: 22,
                      color: c.muted,
                      marginTop: 7,
                    }}
                  >
                    {r.content.replace(/[#*]/g, '')}
                  </Text>
                ) : null}
              </View>
              <ChevronRight size={18} color={c.muted} />
            </View>
          </Card>
        </Pressable>
      ))}
      {records.data?.nextOffset !== null &&
        records.data?.nextOffset !== undefined && (
          <Button
            title={t('More saved items', 'المزيد')}
            secondary
            onPress={() => setOffset(records.data.nextOffset)}
          />
        )}
      <Button
        title={t(
          'Bring a MemoMind meeting result',
          'أضف نتيجة اجتماع من MemoMind',
        )}
        secondary
        onPress={async () => {
          try {
            const raw = await Native.pickTranscript();
            if (raw) {
              const data = await queueMeeting(JSON.parse(raw));
              navigation.navigate('MeetingImport', { shared: data });
            }
          } catch (e: any) {
            Alert.alert('MemoMind', e.message);
          }
        }}
      />
    </Page>
  );
}
export function SavedDetailScreen({ route, navigation }: any) {
  const { id } = route.params,
    t = useT(),
    c = useColors(),
    cache = useQueryClient(),
    [answer, setAnswer] = useState(''),
    [copied, setCopied] = useState(false),
    [busy, setBusy] = useState(false);
  const query = useQuery({
      queryKey: ['record', id],
      queryFn: () => read(`/records/${id}`),
    }),
    children = useQuery({
      queryKey: ['children', id],
      queryFn: () => read(`/records?parentId=${id}&limit=100`),
    });
  const r = query.data;
  if (!r)
    return (
      <Page>
        <ErrorBox error={query.error} />
        <ActivityIndicator color={c.primary} />
      </Page>
    );
  async function ask(prompt: string) {
    try {
      await sendCompanion(prompt, id);
      navigation.navigate('Main', { screen: 'Companion' });
    } catch (e: any) {
      Alert.alert('Nexus', e.message);
    }
  }
  const section = (label: string, value: any) =>
    value &&
    (Array.isArray(value)
      ? value.length
      : typeof value === 'string' && value.trim()) ? (
      <Card key={label}>
        <View style={{ marginBottom: 12 }}>
          <Title>{label}</Title>
        </View>
        <Reading
          text={
            Array.isArray(value) ? value.map(v => `• ${v}`).join('\n') : value
          }
        />
      </Card>
    ) : null;
  const script = r.data.script || r.content;
  return (
    <Page>
      <Heading
        eyebrow={(kindLabels as any)[r.kind] ?? r.kind}
        title={r.title}
        subtitle={
          r.due_at
            ? `${t('Due', 'الموعد')}: ${DateTime.fromISO(
                r.due_at,
              ).toLocaleString(DateTime.DATETIME_MED)}`
            : r.event_at
            ? DateTime.fromISO(r.event_at).toLocaleString(DateTime.DATETIME_MED)
            : undefined
        }
      />
      {r.kind === 'meeting' && (
        <Card>
          <Body muted>
            {r.data.sourceProvider === 'memomind'
              ? t(
                  'Captured and processed in MemoMind. Nexus keeps the shared result and helps with what comes next.',
                  'سُجل وعولج في MemoMind. يحتفظ Nexus بالنتيجة المشتركة ويساعدك في الخطوات التالية.',
                )
              : t('Saved meeting material', 'مادة اجتماع محفوظة')}
          </Body>
          {!r.event_at && (
            <>
              <Body muted style={{ marginTop: 8 }}>
                {t(
                  'The shared result has no meeting date, so it is not included in daily meeting counts yet.',
                  'لا يوجد تاريخ للاجتماع في النتيجة، لذلك لم يُحسب ضمن اجتماعات اليوم.',
                )}
              </Body>
              <Button
                title={t('Set the meeting date', 'حدد تاريخ الاجتماع')}
                secondary
                busy={busy}
                onPress={async () => {
                  setBusy(true);
                  try {
                    const at = await Native.chooseDateTime(Date.now(), true);
                    if (at !== null) {
                      await request(
                        `/records/${id}`,
                        {
                          version: r.version,
                          record: {
                            id: r.id,
                            kind: r.kind,
                            title: r.title,
                            content: r.content,
                            classification: r.classification,
                            status: r.status,
                            source: r.source,
                            eventAt: new Date(at).toISOString(),
                            dueAt: r.due_at,
                            parentId: r.parent_id,
                            data: { ...r.data, dateKnown: true },
                          },
                        },
                        'PUT',
                      );
                      cache.invalidateQueries();
                    }
                  } catch (e: any) {
                    Alert.alert('Meeting', e.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </>
          )}
        </Card>
      )}
      {r.kind === 'briefing' ? (
        <>
          <Card>
            <Reading text={script} />
          </Card>
          <Body muted>
            {t(
              'Ready for the official MemoMind teleprompter. Copy the script into MemoMind, or share it if your installed version accepts text.',
              'جاهز لتلقين MemoMind الرسمي. انسخ النص إلى MemoMind أو شاركه إذا كانت نسختك تقبل النصوص.',
            )}
          </Body>
          <Button
            title={
              copied
                ? t('Script copied', 'تم نسخ النص')
                : t('Copy teleprompter script', 'نسخ نص التلقين')
            }
            onPress={() => Native.copyText(script).then(() => setCopied(true))}
          />
          <Button
            title={t('Share script', 'مشاركة النص')}
            secondary
            onPress={() =>
              Share.share({ title: r.title, message: script }).catch(e =>
                Alert.alert('Share', e.message),
              )
            }
          />
        </>
      ) : r.kind === 'meeting' ? (
        section(
          t('MemoMind result', 'نتيجة MemoMind'),
          r.data.nativeSummary || r.data.summary || r.content,
        )
      ) : (
        section(t('For you', 'لك'), r.content)
      )}
      {r.kind === 'lesson' && (
        <>
          <LessonVisual visual={r.data.visual} />
          {section(t('The idea', 'الفكرة'), r.data.intuition)}
          {section(t('Work through it', 'تعلم خطوة بخطوة'), r.data.derivation)}
          {section(t('Examples', 'أمثلة'), r.data.examples)}
          {section(t('Try it yourself', 'جرب بنفسك'), r.data.questions)}
          <LessonPractice record={r} ask={ask} />
          <Card>
            <Input
              label={t('Your answer or question', 'إجابتك أو سؤالك')}
              value={answer}
              onChangeText={setAnswer}
              multiline
              placeholder={t('Explain it in your own words…', 'اشرح بطريقتك…')}
            />
            <Button
              title={t(
                'Get feedback & the next step',
                'احصل على ملاحظات والخطوة التالية',
              )}
              disabled={!answer.trim()}
              onPress={() =>
                ask(
                  `My answer/question about this lesson: ${answer}\nGive me useful feedback, remember what I understand and struggle with, and prepare the next suitable exercise.`,
                )
              }
            />
          </Card>
        </>
      )}
      {r.kind === 'meeting' && (
        <>
          {r.data.analysisProvider === 'chatgpt_android'
            ? section(t('Nexus follow-through', 'متابعة Nexus'), r.data.summary)
            : null}
          {section(
            t('Lessons learned', 'الدروس المستفادة'),
            r.data.lessonsLearned,
          )}
          {section(t('What went well', 'ما سار جيداً'), r.data.wentWell)}
          {section(
            t('What could improve', 'ما يمكن تحسينه'),
            r.data.improvements,
          )}
          {section(
            t('Decisions ahead', 'القرارات القادمة'),
            r.data.decisionsNeeded,
          )}
          <Button
            title={t(
              'Prepare my next meeting & script',
              'جهز اجتماعي القادم ونص التلقين',
            )}
            onPress={() =>
              ask(
                'Using this meeting and its follow-ups, prepare my next meeting: objectives, questions, decisions to take and a short spoken script for the MemoMind teleprompter. Save the briefing linked to this meeting.',
              )
            }
          />
          <Button
            title={t('Connect the follow-ups', 'اربط خطوات المتابعة')}
            secondary
            onPress={() =>
              ask(
                'Use the existing MemoMind result. Connect its follow-ups to my commitments and projects. Keep the native summary intact. Identify only missing lessons, what went well, improvements and decisions I need to make; explain options. Save uncertain actions as proposed, with source excerpts.',
              )
            }
          />
        </>
      )}
      {section(t('Talking points', 'النقاط الرئيسية'), r.data.talkingPoints)}
      {section(t('Next step', 'الخطوة التالية'), r.data.nextAction)}
      {section(t('Feedback', 'الملاحظات'), r.data.feedback)}
      {section(t('Sources', 'المصادر'), r.data.references)}
      {section(t('Decisions', 'القرارات'), r.data.decisions)}
      {section(t('Blockers', 'العوائق'), r.data.blockers)}
      {section(t('Architecture', 'البنية'), r.data.architecture)}
      {section(t('Preferences', 'التفضيلات'), r.data.preferences)}
      {r.classification !== 'restricted' && <GlassesButton recordId={r.id} />}
      <RecordActions record={r} navigation={navigation} ask={ask} />
      {r.kind === 'meeting' && <MeetingAudio id={r.id} />}
      {!!children.data?.items?.length && (
        <View style={{ marginTop: 18 }}>
          <Title>{t('Connected to this', 'متصل بهذا')}</Title>
          {children.data.items.map((item: any) => (
            <Button
              key={item.id}
              title={item.title}
              secondary
              onPress={() => navigation.push('SavedDetail', { id: item.id })}
            />
          ))}
        </View>
      )}
      <Button
        title={t('Talk about this', 'تحدث عن هذا')}
        secondary
        onPress={() => {
          useCompanion.setState({
            sourceId: id,
            draft: `About “${r.title}”: `,
          });
          navigation.navigate('Main', { screen: 'Companion' });
        }}
      />
    </Page>
  );
}
export function MeetingImportScreen({ route, navigation }: any) {
  const t = useT(),
    cache = useQueryClient(),
    [result, setResult] = useState<any>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setError('');
    try {
      const shared = route.params?.shared ?? (await pendingMeetings())[0];
      if (!shared)
        throw new Error(
          'Share a text result from MemoMind or choose an exported text file.',
        );
      const value = await request('/meetings/native', {
        text: shared.text,
        title: shared.title,
        filename: shared.filename,
        provider: 'memomind',
      });
      await removeMeeting(shared.shareId);
      setResult(value);
      cache.invalidateQueries();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    setResult(null);
    void save();
  }, [route.params?.shared?.shareId]);
  return (
    <Page>
      <Heading
        title={t('From your glasses, remembered.', 'من نظارتك إلى ذاكرتك.')}
        subtitle={t(
          'MemoMind handles the recording and native AI. Nexus keeps the result and connects your next steps.',
          'MemoMind يسجل ويعالج بالذكاء الاصطناعي. Nexus يحفظ النتيجة ويربط الخطوات التالية.',
        )}
      />
      <ErrorBox error={error} />
      {busy ? (
        <Card>
          <ActivityIndicator />
          <Body>{t('Saving the shared result…', 'جارٍ حفظ النتيجة…')}</Body>
        </Card>
      ) : result ? (
        <Card>
          <Title>{result.record.title}</Title>
          <Body muted>
            {result.duplicate
              ? t(
                  'Already saved. No duplicate meeting was created.',
                  'محفوظ بالفعل. لم يُنشأ اجتماع مكرر.',
                )
              : t(
                  'Saved with the original MemoMind material.',
                  'تم الحفظ مع مادة MemoMind الأصلية.',
                )}
          </Body>
          <Button
            title={t('Open meeting', 'فتح الاجتماع')}
            onPress={() =>
              navigation.replace('SavedDetail', { id: result.record.id })
            }
          />
        </Card>
      ) : (
        <Button title={t('Retry saving', 'إعادة المحاولة')} onPress={save} />
      )}
    </Page>
  );
}
