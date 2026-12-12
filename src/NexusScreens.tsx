import {ConversationTools} from './ConversationTools';
import {AutomaticMemory} from './AutomaticMemory';
import React, { useState, useEffect,useRef } from 'react';
import { View, Text, Pressable, ScrollView, Alert, Share } from 'react-native';
import {
  useQuery,
  useQueryClient,
  useInfiniteQuery,
} from '@tanstack/react-query';
import {
  Sun,
  ArrowUpRight,
  ChevronRight,
  Search,
  UserRound,
  AudioLines,
  Brain,
  Clock,
  CalendarDays,
  Check,
  Bookmark,
  Sparkles,
  ChartNoAxesCombined,
} from 'lucide-react-native';
import { DateTime } from 'luxon';
import {
  Page,
  Heading,
  Body,
  Title,
  Button,
  Input,
  Select,
  ErrorBox,
  useColors,
  useT,
  Tag,
  Card,
} from './ui';
import { read, request } from './services';
import { useApp } from './state';
import { Native } from './native';
import { useRecorder, duration } from './recorder';
import { startCompanion } from './companion';

export function NexusHeader({
  title,
  subtitle,
  navigation,
}: {
  title: string;
  subtitle: string;
  navigation: any;
}) {
  const c = useColors(),
    ar = useApp(s => s.language).startsWith('ar');
  return (
    <>
      <View
        style={{
          flexDirection: ar ? 'row-reverse' : 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 28,
        }}
      >
        <Text
          style={{
            color: c.text,
            fontSize: 27,
            fontWeight: '800',
            letterSpacing: -1,
          }}
        >
          nexus<Text style={{ color: c.primary }}>.</Text>
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Search your history" onPress={()=>navigation.navigate('Search')} style={{marginStart:'auto',padding:12,marginEnd:8}}><Search size={21} color={c.primary}/></Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Profile and settings"
          onPress={() => navigation.navigate('Settings')}
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: c.soft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <UserRound size={21} color={c.primary} />
        </Pressable>
      </View>
      <Heading title={title} subtitle={subtitle} />
    </>
  );
}
function Section({
  title,
  action,
  onPress,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
}) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: 28,
        marginBottom: 15,
      }}
    >
      <Text style={{ fontSize: 18, fontWeight: '700', color: c.text }}>
        {title}
      </Text>
      {action && (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          style={{ padding: 8 }}
        >
          <Text style={{ color: c.primary, fontWeight: '600' }}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
}
function Empty({
  title,
  body,
  icon: Icon = AudioLines,
}: {
  title: string;
  body: string;
  icon?: any;
}) {
  const c = useColors();
  return (
    <View style={{ paddingVertical: 28, alignItems: 'center', gap: 10 }}>
      <View style={{ backgroundColor: c.soft, padding: 18, borderRadius: 24 }}>
        <Icon size={28} color={c.primary} />
      </View>
      <Title>{title}</Title>
      <Body muted style={{ textAlign: 'center', maxWidth: 320 }}>
        {body}
      </Body>
    </View>
  );
}
export function ConversationRow({
  item,
  navigation,
}: {
  item: any;
  navigation: any;
}) {
  const c = useColors(),
    t = useT();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => navigation.navigate('ConversationDetail', { id: item.id })}
      style={{
        paddingVertical: 20,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <AudioLines size={19} color={c.primary} />
        <Text style={{ color: c.muted, fontSize: 12, flex: 1 }}>
          {DateTime.fromISO(item.started_at).toFormat('ccc, d LLL · h:mm a')} ·{' '}
          {duration(item.speech_ms ?? 0)}
        </Text>
        {item.favorite && <Bookmark size={16} color={c.primary} />}
      </View>
      <Text
        style={{
          color: c.text,
          fontWeight: '700',
          fontSize: 19,
          lineHeight: 26,
        }}
      >
        {item.title_override ||
          item.report?.title ||
          t('Recorded conversation', 'محادثة مسجلة')}
      </Text>
      {item.report?.summary ? (
        <Text
          numberOfLines={2}
          style={{ color: c.muted, lineHeight: 22, fontSize: 14 }}
        >
          {item.report.summary}
        </Text>
      ) : (
        <Body muted>
          {t(
            'Your transcript is kept safely while intelligence is prepared.',
            'النص محفوظ بأمان أثناء إعداد الملخص.',
          )}
        </Body>
      )}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Tag
          text={
            item.report_status === 'ready'
              ? t('Ready', 'جاهز')
              : item.closed_at
              ? t('Analysis pending', 'في انتظار التحليل')
              : t('Recording', 'جارٍ التسجيل')
          }
        />
        {item.report?.actionItems?.length > 0 && (
          <Body muted>
            {item.report.actionItems.length} {t('follow-ups', 'متابعات')}
          </Body>
        )}
        <ChevronRight size={17} color={c.muted} />
      </View>
    </Pressable>
  );
}
export function TodayScreen({ navigation }: any) {
  const c = useColors(),
    t = useT(),
    q = useQuery({
      queryKey: ['product-today'],
      queryFn: () => read('/product/today'),
      refetchInterval: 20000,
    }),
    data = q.data;
  return (
    <Page
      onRefresh={() => {
        void q.refetch();
      }}
    >
      <NexusHeader
        title={t('A little clarity.', 'رؤية أوضح.')}
        subtitle={DateTime.now()
          .setLocale(useApp.getState().language)
          .toFormat('cccc, d LLLL')}
        navigation={navigation}
      />
      <ErrorBox error={q.error} />
      <View
        style={{
          backgroundColor: c.soft,
          borderRadius: 26,
          padding: 24,
          gap: 14,
        }}
      >
        <Sparkles size={24} color={c.primary} />
        <Text
          style={{
            color: c.text,
            fontSize: 23,
            lineHeight: 31,
            fontWeight: '600',
          }}
        >
          {t('Space for what matters.', 'مساحة لما يهمك.')}
        </Text>
        <Body>
          {data?.briefing?.status === 'completed'
            ? data.briefing.response
            : t(
                'Your conversations, decisions and commitments come together here.',
                'محادثاتك وقراراتك والتزاماتك تجتمع هنا.',
              )}
        </Body>
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('Companion')}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            paddingVertical: 8,
          }}
        >
          <Text style={{ color: c.primary, fontWeight: '700' }}>
            {t('Ask about your day', 'اسأل عن يومك')}
          </Text>
          <ArrowUpRight size={18} color={c.primary} />
        </Pressable>
      </View>
      <Section title={t('On your agenda', 'على جدولك')} />
      {data?.agenda?.length ? (
        data.agenda.map((e: any) => (
          <View
            key={e.id}
            style={{
              borderStartWidth: 3,
              borderStartColor: c.primary,
              paddingStart: 16,
              marginBottom: 18,
            }}
          >
            <Body muted>
              {DateTime.fromISO(e.starts_at).toFormat('h:mm a')}
            </Body>
            <Title>{e.title}</Title>
            <Body muted>{t('Calendar event','موعد من التقويم')}</Body>
            <Button secondary title={e.preparation?.text?t('View preparation','عرض التحضير'):t('Meeting details','تفاصيل الاجتماع')} onPress={()=>navigation.navigate('Agenda',{id:e.id})}/>
          </View>
        ))
      ) : (
        <Body muted>
          {t(
            'No calendar events for today. Connect your calendar in Settings.',
            'لا توجد مواعيد اليوم. اربط التقويم من الإعدادات.',
          )}
        </Body>
      )}
      <Section title={t('Follow through', 'تابع التزاماتك')} />
      {data?.actions?.length ? (
        data.actions.slice(0, 5).map((a: any) => (
          <Pressable
            key={a.id}
            onPress={() => navigation.navigate('SavedDetail', { id: a.id })}
            style={{
              paddingVertical: 13,
              flexDirection: 'row',
              gap: 12,
              borderBottomWidth: 1,
              borderBottomColor: c.border,
            }}
          >
            <View
              style={{
                width: 21,
                height: 21,
                borderRadius: 7,
                borderWidth: 1,
                borderColor: c.muted,
              }}
            />
            <View style={{ flex: 1 }}>
              <Body>{a.title}</Body>
              <Body muted>
                {a.status === 'proposed'
                  ? t('For your review', 'للمراجعة')
                  : a.due_at
                  ? DateTime.fromISO(a.due_at).toRelative()
                  : t('No deadline set', 'بدون موعد نهائي')}
              </Body>
            </View>
            <ChevronRight size={18} color={c.muted} />
          </Pressable>
        ))
      ) : (
        <Body muted>
          {t(
            'You’re all caught up. Proposed actions from conversations will appear here.',
            'كل شيء تحت السيطرة. ستظهر هنا الإجراءات المقترحة من محادثاتك.',
          )}
        </Body>
      )}
      <Section
        title={t('Recently remembered', 'آخر المحادثات')}
        action={t('View all', 'عرض الكل')}
        onPress={() => navigation.navigate('Conversations')}
      />
      {data?.conversations?.length ? (
        data.conversations.map((item: any) => (
          <ConversationRow key={item.id} item={item} navigation={navigation} />
        ))
      ) : (
        <Empty
          title={t('Start with a conversation', 'ابدأ بمحادثة')}
          body={t(
            'Record a meeting or a voice note. Nexus keeps the words and helps you find what matters.',
            'سجّل اجتماعًا أو ملاحظة صوتية. نيكسس يحفظ الكلمات ويساعدك على تذكر المهم.',
          )}
        />
      )}
    </Page>
  );
}
export function ConversationsScreen({ navigation }: any) {
  const t = useT(),
    c = useColors(),
    [query, setQuery] = useState(''),
    [filter, setFilter] = useState('all');
  const q = useInfiniteQuery({
    queryKey: ['product-conversations', query, filter],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      read(
        `/product/conversations?offset=${pageParam}&q=${encodeURIComponent(
          query,
        )}${
          filter === 'favorites'
            ? '&favorite=true'
            : filter === 'archive'
            ? '&archived=true'
            : filter === 'meetings'
            ? '&category=meeting'
            : ''
        }`,
      ),
    getNextPageParam: (last: any) => last.nextOffset ?? undefined,
  });
  const items = q.data?.pages.flatMap((p: any) => p.items) ?? [];
  return (
    <Page
      onRefresh={() => {
        void q.refetch();
      }}
    >
      <NexusHeader
        title={t('Conversations', 'المحادثات')}
        subtitle={t(
          'The words. The meaning. The moments.',
          'الكلمات. المعاني. اللحظات.',
        )}
        navigation={navigation}
      />
      <Input
        label={t('Search conversations', 'ابحث في المحادثات')}
        value={query}
        onChangeText={setQuery}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, marginVertical: 12 }}
      >
        {[
          ['all', t('All', 'الكل')],
          ['meetings', t('Meetings', 'الاجتماعات')],
          ['favorites', t('Favorites', 'المفضلة')],
          ['archive', t('Archived', 'الأرشيف')],
        ].map(([id, label]) => (
          <Pressable
            key={id}
            onPress={() => setFilter(id)}
            style={{
              backgroundColor: filter === id ? c.primary : c.surface,
              paddingVertical: 11,
              paddingHorizontal: 19,
              borderRadius: 22,
            }}
          >
            <Text
              style={{
                color: filter === id ? '#fff' : c.muted,
                fontWeight: '600',
              }}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <ErrorBox error={q.error} />
      {items.map((item: any) => (
        <ConversationRow key={item.id} item={item} navigation={navigation} />
      ))}
      {!q.isLoading && !items.length && (
        <Empty
          title={t('Every conversation has a place', 'لكل محادثة مكان')}
          body={t(
            'Record from your phone or watch, or import a transcript. Your history will appear here.',
            'سجّل من الهاتف أو الساعة، أو استورد نصًا. سيظهر سجلك هنا.',
          )}
        />
      )}
      {q.hasNextPage && (
        <Button
          secondary
          title={t('Load more', 'عرض المزيد')}
          busy={q.isFetchingNextPage}
          onPress={() => {
            void q.fetchNextPage();
          }}
        />
      )}
      <Button
        secondary
        title={t('Import transcript', 'استيراد نص')}
        onPress={() => navigation.navigate('MeetingImport')}
      />
    </Page>
  );
}
export function ConversationDetailScreen({ route, navigation }: any) {
  const transcriptScroll=useRef<React.ElementRef<typeof ScrollView>>(null);
  const id = route.params.id,
    c = useColors(),
    t = useT(),
    [tab, setTab] = useState(route.params.partId ? 'transcript' : 'overview'),
    [editing, setEditing] = useState<any>(null),
    [error, setError] = useState<any>(null),
    cache = useQueryClient();
  const q = useQuery({
      queryKey: ['conversation', id],
      queryFn: () => read(`/audio/conversations/${id}`),
      refetchInterval: 20000,
    }),
    d = q.data;
  useEffect(()=>{if(d?.merged_into)navigation.replace('ConversationDetail',{id:d.merged_into});},[d?.merged_into,navigation]);
  useEffect(()=>{if(route.params.partId)setTab('transcript');},[route.params.partId]);
  async function change(body: any) {
    try {
      await request(
        `/product/conversations/${id}`,
        { version: d.version, ...body },
        'PUT',
      );
      void cache.invalidateQueries();
    } catch (e) {
      setError(e);
    }
  }
  if (!d)
    return (
      <Page>
        <Body>{t('Opening conversation…', 'جارٍ فتح المحادثة…')}</Body>
        <ErrorBox error={q.error} />
      </Page>
    );
  const r = d.report;
  return (
    <Page scrollRef={transcriptScroll}>
      <Heading
        title={d.title_override || r?.title || t('Conversation', 'محادثة')}
        subtitle={`${DateTime.fromISO(d.started_at).toFormat(
          'd LLL yyyy · h:mm a',
        )} · ${duration(d.speech_ms)}`}
      />
      <View
        style={{
          flexDirection: 'row',
          gap: 8,
          flexWrap: 'wrap',
          marginBottom: 16,
        }}
      >
        {['overview', 'transcript', 'audio'].map(x => (
          <Pressable
            key={x}
            onPress={() => setTab(x)}
            style={{
              padding: 12,
              backgroundColor: tab === x ? c.soft : c.surface,
              borderRadius: 15,
            }}
          >
            <Text
              style={{
                color: tab === x ? c.primary : c.muted,
                fontWeight: '600',
              }}
            >
              {x === 'overview'
                ? t('Overview', 'نظرة عامة')
                : x === 'transcript'
                ? t('Transcript', 'النص')
                : t('Audio', 'الصوت')}
            </Text>
          </Pressable>
        ))}
      </View>
      <ErrorBox error={error || q.error} />
      {tab === 'overview' && (
        <>
          {r?.summary ? (
            <>
              <Body style={{ fontSize: 17, lineHeight: 28 }}>{r.summary}</Body>
              <Section title={t('Key points', 'النقاط الرئيسية')} />
              {r.keyPoints?.map((p: string, i: number) => (
                <Body key={i} style={{ marginBottom: 12 }}>
                  • {p}
                </Body>
              ))}
              <Section title={t('Decisions', 'القرارات')} />
              {r.decisions?.map((p: any, i: number) => (
                <Body key={i} style={{ marginBottom: 12 }}>
                  • {typeof p === 'string' ? p : p.text}
                </Body>
              ))}
              <Section title={t('Follow-ups to review', 'متابعات للمراجعة')} />
              {d.suggestions?.map((a: any) => (
                <Pressable
                  key={a.id}
                  onPress={() =>
                    navigation.navigate('SavedDetail', { id: a.id })
                  }
                  style={{ paddingVertical: 14 }}
                >
                  <Body>{a.title}</Body>
                  <Tag text={a.status} />
                </Pressable>
              ))}
              {r.openQuestions?.length > 0 && (
                <Section title={t('Open questions', 'أسئلة مفتوحة')} />
              )}{' '}
              {r.openQuestions?.map((p: string, i: number) => (
                <Body key={i}>• {p}</Body>
              ))}
            </>
          ) : (
            <Empty
              title={t('Intelligence is on its way', 'التحليل قادم')}
              body={t(
                'Your transcript is available. Analysis resumes when your phone and ChatGPT authorization are ready.',
                'النص متاح. يستأنف التحليل عندما يكون الهاتف واتصال ChatGPT جاهزين.',
              )}
            />
          )}
          {!!r?.purpose&&<Card><Title>{t('Purpose','\u0627\u0644\u063a\u0631\u0636')}</Title><Body>{r.purpose}</Body></Card>}
          {!!r?.risks?.length&&<Card><Title>{t('Risks','\u0627\u0644\u0645\u062e\u0627\u0637\u0631')}</Title>{r.risks.map((risk:string,i:number)=><Body key={i}>{risk}</Body>)}</Card>}
          {!!r?.followUpDraft&&<Card><Title>{t('Follow-up draft','\u0645\u0633\u0648\u062f\u0629 \u0645\u062a\u0627\u0628\u0639\u0629')}</Title><Body>{r.followUpDraft}</Body><Button secondary title={t('Share draft','\u0645\u0634\u0627\u0631\u0643\u0629 \u0627\u0644\u0645\u0633\u0648\u062f\u0629')} onPress={()=>Share.share({message:r.followUpDraft})}/></Card>}
          <Section title={t('Continue the conversation', 'واصل المحادثة')} />
          <Button
            title={t('Ask about this conversation', 'اسأل عن هذه المحادثة')}
            onPress={async () => {
              await startCompanion(
                t(
                  'What matters most in this conversation?',
                  'ما أهم ما ورد في هذه المحادثة؟',
                ),
                d.report_record_id ?? undefined,
              );
              navigation.navigate('Companion');
            }}
          />
          <Button
            secondary
            title={t('Open PDF report', 'فتح تقرير PDF')}
            onPress={() =>
              Native.exportConversationReport(id, false).catch(setError)
            }
          />
          <Button secondary title={t('Download PDF','تنزيل PDF')} onPress={()=>Native.saveConversationPdf(id).catch(setError)}/>
          <Button secondary title={t('Share PDF','مشاركة PDF')} onPress={()=>Native.exportConversationReport(id,true).catch(setError)}/>
          <Button
            secondary
            title={
              d.favorite
                ? t('Remove favorite', 'إزالة من المفضلة')
                : t('Add to favorites', 'إضافة للمفضلة')
            }
            onPress={() => change({ favorite: !d.favorite })}
          />
          <Button
            secondary
            title={
              d.archived_at
                ? t('Restore conversation', 'استعادة المحادثة')
                : t('Archive conversation', 'أرشفة المحادثة')
            }
            onPress={() => change({ archived: !d.archived_at })}
          />
          <Button
            secondary
            title={t('Share summary', 'مشاركة الملخص')}
            onPress={() =>
              Share.share({
                message: [d.title_override || r?.title, r?.summary]
                  .filter(Boolean)
                  .join('\n\n'),
              })
            }
          />
          <ConversationTools conversation={d} navigation={navigation}/>
        </>
      )}
      {tab === 'transcript' &&
        d.parts.map((p: any) => (
          <View
            key={p.id}
            onLayout={event=>{if(p.id===route.params.partId)transcriptScroll.current?.scrollTo({y:Math.max(0,event.nativeEvent.layout.y-20),animated:true});}}
            style={{
              paddingVertical: 16,
              backgroundColor:p.id===route.params.partId?c.soft:undefined,
              paddingHorizontal:p.id===route.params.partId?12:0,
              borderBottomWidth: 1,
              borderBottomColor: c.border,
            }}
          >
            <Body muted>
              {DateTime.fromISO(p.started_at).toFormat('h:mm a')}
            </Body>
            {editing?.id === p.id ? (
              <>
                <Input
                  label={t('Correct transcript', 'تصحيح النص')}
                  multiline
                  value={editing.text}
                  onChangeText={text => setEditing({ ...editing, text })}
                />
                <Button
                  title={t('Save correction', 'حفظ التصحيح')}
                  onPress={async () => {
                    try {
                      await request(
                        `/product/conversations/${id}/transcript/${p.id}`,
                        { version: d.version, text: editing.text },
                        'PUT',
                      );
                      setEditing(null);
                      void q.refetch();
                    } catch (e) {
                      setError(e);
                    }
                  }}
                />
              </>
            ) : (
              <>
                {p.segments?.length?p.segments.map((segment:any,i:number)=><View key={i} style={{paddingVertical:8}}><Pressable accessibilityRole="button" onPress={()=>{const at=segment.at??Date.parse(p.started_at);const chunk=d.chunks.find((ch:any)=>Date.parse(ch.started_at)<=at&&Date.parse(ch.started_at)+ch.duration_ms>at&&['database','directory'].includes(ch.storage));if(chunk)void Native.playRecording(chunk.id,Math.max(0,at-Date.parse(chunk.started_at))).catch(setError);else setError(new Error(t('Original audio is not available for this timestamp.','\u0627\u0644\u0635\u0648\u062a \u0627\u0644\u0623\u0635\u0644\u064a \u063a\u064a\u0631 \u0645\u062a\u0627\u062d \u0644\u0647\u0630\u0627 \u0627\u0644\u062a\u0648\u0642\u064a\u062a.')));}}><Text style={{color:c.primary,paddingVertical:8}}>{DateTime.fromMillis(segment.at??Date.parse(p.started_at)).toFormat('HH:mm:ss')} {'\u00b7'} {segment.speaker||t('Unknown speaker','\u0645\u062a\u062d\u062f\u062b \u063a\u064a\u0631 \u0645\u0639\u0631\u0648\u0641')}</Text></Pressable><Body>{segment.text}</Body></View>):<Body>{p.text}</Body>}
                <Button
                  secondary
                  title={t('Correct', 'تصحيح')}
                  onPress={() => setEditing({ id: p.id, text: p.text })}
                />
              </>
            )}
          </View>
        ))}
      {tab === 'audio' && (
        <>
          <Body muted>
            {t(
              'Choose a recording to play. Original audio follows your retention settings.',
              'اختر تسجيلًا للاستماع. يتم الاحتفاظ بالصوت حسب إعداداتك.',
            )}
          </Body>
          {d.chunks.map((chunk: any) => (
            <Button
              key={chunk.id}
              secondary
              title={`${chunk.source} · ${DateTime.fromISO(
                chunk.started_at,
              ).toFormat('h:mm a')} · ${duration(chunk.duration_ms)}`}
              onPress={() => Native.playRecording(chunk.id, 0).catch(setError)}
            />
          ))}
          <Button
            secondary
            title={t('Stop playback', 'إيقاف التشغيل')}
            onPress={() => Native.stopPlayback()}
          />
        </>
      )}
    </Page>
  );
}
export function MemoryScreen({ navigation }: any) {
  const t = useT(),
    c = useColors(),
    [query, setQuery] = useState(''),
    [kind, setKind] = useState(''),
    [entity,setEntity]=useState(''),[topic,setTopic]=useState(''),
    [view,setView] = useState('active'),
    [error, setError] = useState<any>(null),
    q = useInfiniteQuery({
      initialPageParam:0,
      getNextPageParam:(p:any)=>p.nextOffset??undefined,
      queryKey: ['product-memory', query, kind,view,entity,topic],
      refetchInterval: 15000,
      queryFn: ({pageParam}) =>
        read(
          `/product/memory?offset=${pageParam}&view=${view}&entity=${encodeURIComponent(entity)}&topic=${encodeURIComponent(topic)}&q=${encodeURIComponent(query)}${
            kind ? '&kind=' + kind : ''
          }`,
        ),
    });
  const facets=useQuery({queryKey:['memory-facets'],queryFn:()=>read('/product/memory-facets')});
  async function update(m: any, patch: any) {
    try {
      await request(
        `/product/memory/${m.id}`,
        { version: m.version, ...patch },
        'PUT',
      );
      await q.refetch();
    } catch (e) {
      setError(e);
    }
  }
  return (
    <Page>
      <NexusHeader
        title={t('Memory, handled for you.', 'ذاكرتك، دون مجهود منك.')}
        subtitle={t(
          'Nexus remembers. You can correct or delete anything, anytime.',
          'نيكسس يتذكر. يمكنك تعديل أو حذف أي شيء في أي وقت.',
        )}
        navigation={navigation}
      />
      <AutomaticMemory navigation={navigation}/>
      <Input
        label={t('Search your memories', 'ابحث في ذكرياتك')}
        value={query}
        onChangeText={setQuery}
      />
      <Select label={t('People','الأشخاص')} value={entity} onChange={setEntity} options={[{value:'',label:t('Everyone','الجميع')},...(facets.data?.people??[]).map((p:any)=>({value:p.name,label:p.name+' · '+p.count}))]}/>
      <Select label={t('Topics','الموضوعات')} value={topic} onChange={setTopic} options={[{value:'',label:t('Every topic','كل الموضوعات')},...(facets.data?.topics??[]).map((p:any)=>({value:p.name,label:p.name+' · '+p.count}))]}/>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{[['active',t('Active','\u0627\u0644\u0646\u0634\u0637\u0629')],['review',t('Review','\u0645\u0631\u0627\u062c\u0639\u0629')],['excluded',t('Excluded','\u0627\u0644\u0645\u0633\u062a\u0628\u0639\u062f\u0629')],['archived',t('Archive','\u0627\u0644\u0623\u0631\u0634\u064a\u0641')]].map(([id,label])=><Button key={id} secondary title={(view===id?'\u2713 ':'')+label} onPress={()=>setView(id)}/>)}</View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, marginVertical: 15 }}
      >
        {[
          ['', t('All', 'الكل')],
          ['person', t('People', 'الأشخاص')],
          ['decision', t('Decisions', 'القرارات')],
          ['commitment', t('Commitments', 'الالتزامات')],
          ['knowledge', t('Knowledge', 'المعرفة')],
          ['idea', t('Ideas', 'الأفكار')],
        ].map(([id, label]) => (
          <Pressable
            key={id}
            onPress={() => setKind(id)}
            style={{
              backgroundColor: kind === id ? c.primary : c.surface,
              padding: 12,
              borderRadius: 20,
            }}
          >
            <Text style={{ color: kind === id ? '#fff' : c.muted }}>
              {label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <ErrorBox error={error || q.error} />
      {q.data?.pages.flatMap(p=>p.items).map((m: any) => (
        <View
          key={m.id}
          style={{
            paddingVertical: 20,
            borderBottomWidth: 1,
            borderBottomColor: c.border,
            gap: 9,
          }}
        >
          <Tag text={m.kind} />
          {m.source_conversation_id && m.status === 'unverified' && <Body muted>{t('Saved automatically · linked to its source','حُفظت تلقائيًا · مرتبطة بمصدرها')}</Body>}
          <Pressable accessibilityRole="button" onPress={()=>navigation.navigate('MemoryDetail',{id:m.id})}><Title>{m.title}</Title></Pressable>
          <Body muted>{m.content}</Body>
          <Pressable
            onPress={() =>
              m.source_conversation_id ? navigation.navigate('ConversationDetail', {id:m.source_conversation_id,partId:m.source_part_id,timestamp:m.source_timestamp}) : navigation.navigate('MemoryDetail',{id:m.id})
            }
          >
            <Text style={{ color: c.primary, fontSize: 13 }}>
              {t('View source', 'عرض المصدر')} ·{' '}
              {DateTime.fromISO(m.source_timestamp ?? m.created_at).toFormat(
                'd LLL yyyy',
              )}
            </Text>
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Button
              secondary
              title={t('Exclude from AI', 'استبعاد من الذكاء الاصطناعي')}
              onPress={() => update(m, { excluded: true })}
            />
          </View>
        </View>
      ))}
      {!q.isLoading && !q.data?.pages.some(p=>p.items.length) && (
        <Empty
          icon={Brain}
          title={t('A memory that grows with you', 'ذاكرة تنمو معك')}
          body={t(
            'Useful facts, decisions and ideas from your conversations will collect here, each linked to its source.',
            'ستجتمع هنا الحقائق والقرارات والأفكار المفيدة، وكل منها مرتبط بمصدره.',
          )}
        />
      )}
      {q.hasNextPage&&<Button secondary busy={q.isFetchingNextPage} title={t('Load more memories','\u062a\u062d\u0645\u064a\u0644 \u0630\u0643\u0631\u064a\u0627\u062a \u0623\u062e\u0631\u0649')} onPress={()=>q.fetchNextPage()}/>}
      <Button secondary title={t('Write a note (optional)','كتابة ملاحظة (اختياري)')} onPress={()=>navigation.navigate('MemoryDetail',{})}/>
      <Button
        secondary
        title={t('Saved records & commitments', 'السجلات والالتزامات المحفوظة')}
        onPress={() => navigation.navigate('Saved')}
      />
    </Page>
  );
}
export function InsightsScreen({ navigation }: any) {
  const t = useT(),
    c = useColors(),
    q = useQuery({
      queryKey: ['product-insights'],
      queryFn: () => read('/product/insights'),
    }),
    d = q.data;
  return (
    <Page>
      <NexusHeader
        title={t('See the bigger picture.', 'شاهد الصورة الكاملة.')}
        subtitle={t(
          'Patterns grounded in your actual history.',
          'أنماط تستند إلى سجلك الفعلي.',
        )}
        navigation={navigation}
      />
      <ErrorBox error={q.error} />
      <Body muted>{t('LAST 30 DAYS', 'آخر ٣٠ يومًا')}</Body>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          marginVertical: 24,
          gap: 16,
        }}
      >
        {[
          [d?.conversations, t('Conversations', 'محادثات')],
          [d?.minutes, t('Minutes captured', 'دقائق مسجلة')],
          [d?.outstanding, t('Open commitments', 'التزامات قائمة')],
          [d?.overdue, t('Overdue', 'متأخرة')],
        ].map(([value, label]) => (
          <View
            key={String(label)}
            style={{ width: '45%', paddingVertical: 14 }}
          >
            <Text style={{ fontSize: 38, fontWeight: '600', color: c.text }}>
              {value ?? '—'}
            </Text>
            <Body muted>{label}</Body>
          </View>
        ))}
      </View>
      {d?.series?.length ? (
        <View
          style={{
            height: 130,
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: 5,
            marginBottom: 18,
          }}
        >
          {d.series.slice(-30).map((p: any) => (
            <View
              accessibilityLabel={`${p.date}: ${p.count} conversations`}
              key={p.date}
              style={{
                flex: 1,
                height: Math.max(
                  5,
                  (p.count / Math.max(...d.series.map((x: any) => x.count))) *
                    120,
                ),
                backgroundColor: c.primary,
                borderRadius: 5,
              }}
            />
          ))}
        </View>
      ) : (
        <Empty
          icon={ChartNoAxesCombined}
          title={t('Your perspective starts here', 'من هنا تبدأ رؤيتك')}
          body={t(
            'As conversations accumulate, this space reveals activity and follow-through. No estimates or invented progress.',
            'مع تراكم المحادثات، تظهر هنا الأنشطة والمتابعات اعتمادًا على بياناتك.',
          )}
        />
      )}
      <Button secondary title={t('Projects & goals','\u0627\u0644\u0645\u0634\u0631\u0648\u0639\u0627\u062a \u0648\u0627\u0644\u0623\u0647\u062f\u0627\u0641')} onPress={()=>navigation.navigate('Goals')}/>
      <Section title={t('Your reports', 'تقاريرك')} />
      <Button
        title={t('Explore reports', 'استكشف التقارير')}
        onPress={() => navigation.navigate('Reports')}
      />
      <Button
        secondary
        title={t('Processing activity', 'نشاط المعالجة')}
        onPress={() => navigation.navigate('Activity')}
      />
      <Body muted style={{ marginTop: 18 }}>
        {t(
          'Counts are calculated from saved records. Commitments show their current state.',
          'تُحسب الأعداد من السجلات المحفوظة. تعرض الالتزامات حالتها الحالية.',
        )}
      </Body>
    </Page>
  );
}
export function ActivityScreen() {
  const t = useT(),
    q = useQuery({
      queryKey: ['ai-work'],
      queryFn: () => read('/ai/work'),
      refetchInterval: 10000,
    });
  return (
    <Page>
      <Heading
        title={t('Behind the scenes', 'خلف الكواليس')}
        subtitle={t(
          'Your intelligence keeps moving when your phone is available.',
          'يستمر إعداد معلوماتك عندما يكون هاتفك متاحًا.',
        )}
      />
      <ErrorBox error={q.error} />
      {q.data?.items?.map((j: any) => (
        <Card key={j.id}>
          <Title>{j.kind}</Title>
          <Body>{j.status}</Body>
          {j.error && <Body muted>{j.error}</Body>}
        </Card>
      ))}
      {q.data?.items?.length === 0 && (
        <Body muted>
          {t('Nothing waiting right now.', 'لا توجد مهام معلقة الآن.')}
        </Body>
      )}
    </Page>
  );
}
