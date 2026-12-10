import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { read, request } from './services';
import { startCompanion } from './companion';
import { Page, Heading, Card, Title, Body, Button, Input, ErrorBox, useT } from './ui';

export function MomentsScreen({ navigation }: any) {
  const t = useT(), [date, setDate] = useState(''), [notice, setNotice] = useState('');
  const day = useQuery({ queryKey: ['moments', date], queryFn: () => read(`/moments${date ? `?date=${date}` : ''}`),
    enabled: !date || /^\d{4}-\d{2}-\d{2}$/.test(date), refetchInterval: 10000 });
  return <Page><Heading title={t('Your moments', 'لحظاتك')} subtitle={t('Conversations, memories and what comes next.', 'محادثاتك وذكرياتك وخطواتك القادمة.')} />
    <Input label={t('Date · YYYY-MM-DD (blank for today)', 'التاريخ · YYYY-MM-DD (فارغ لليوم)')} value={date} onChangeText={setDate} />
    <ErrorBox error={day.error} />
    <Card><Title>{day.data?.date || t('Today', 'اليوم')}</Title>
      <Body>{Math.round(((day.data?.audio?.recordedMs ?? 0) + (day.data?.totals?.durationMs ?? 0)) / 60000)} {t('minutes recorded', 'دقيقة مسجلة')} · {Math.round((day.data?.audio?.speechMs ?? 0) / 60000)} {t('min of speech', 'دقيقة كلام')} · {day.data?.audio?.conversations ?? 0} {t('conversations', 'محادثات')}</Body>
      <Button title={t('Recorder', 'المسجل')} onPress={() => navigation.navigate('Main', { screen: 'Recorder' })} />
      <Button title={t('Prepare / update my journal', 'إعداد أو تحديث يومياتي')} secondary onPress={async () => {
        try { await request('/moments/journal', { date: day.data?.date }); setNotice(t('Journal queued in your companion.', 'تمت إضافة اليوميات إلى مهام المساعد.')); } catch (e: any) { setNotice(e.message); }
      }} /><Body muted>{notice}</Body>
    </Card>
    {day.data?.journals?.map((r: any) => <Card key={r.id}><Title>{r.title}</Title><Body>{r.content}</Body></Card>)}
    {!!day.data?.sessions?.length && <Card><Title>{t('Capture sessions', 'جلسات التسجيل')}</Title>{day.data.sessions.map((s: any) => <Body key={s.id}>{new Date(s.started_at).toLocaleTimeString()} · {s.status}</Body>)}</Card>}
    {day.data?.items?.filter((r: any) => r.status === 'proposed').map((r: any) => <Card key={r.id}>
      <Title>{r.title}</Title><Body>{r.content}</Body><Body muted>{t('Suggested from a conversation · review before committing', 'اقتراح من محادثة · راجعه قبل الالتزام')}</Body>
      <Button title={t('Review suggestion', 'مراجعة الاقتراح')} onPress={() => navigation.navigate('SavedDetail', { id: r.id })} />
    </Card>)}
    {day.data?.sources?.map((r: any) => <Card key={r.id}>
      <Title>{new Date(r.event_at).toLocaleTimeString()}</Title>
      <Body>{day.data.items.find((i: any) => i.parent_id === r.id && i.kind === 'memory')?.content || r.content}</Body>
      {r.data.capture?.discontinuity && <Body muted>{t('An audio gap was detected.', 'تم اكتشاف انقطاع في الصوت.')}</Body>}
      <Button secondary title={t('Open source transcript', 'فتح النص الأصلي')} onPress={() => navigation.navigate('SavedDetail', { id: r.id })} />
      <Button secondary title={t('Ask about this moment', 'اسأل عن هذه اللحظة')} onPress={async () => { await startCompanion('Help me understand this conversation and its follow-ups.', r.id); navigation.navigate('Companion'); }} />
    </Card>)}
    {!day.data?.sources?.length && <Body muted>{t('Turn on the Recorder to build your journal from the day’s conversations. Imported meeting transcripts are also available in Saved.', 'شغّل المسجل لبناء يومياتك من محادثات اليوم. نصوص الاجتماعات المستوردة متاحة أيضًا في المحفوظات.')}</Body>}
    {day.data?.truncated && <Body muted>{t('Showing the latest captures. Search Saved to find older details.', 'نعرض أحدث التسجيلات. ابحث في المحفوظات عن التفاصيل الأقدم.')}</Body>}
  </Page>;
}
