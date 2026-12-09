import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Bell, BookOpen, CalendarDays, CheckCheck, ChevronRight, FileText, ListChecks, Moon, Settings, Sparkles, Sun, Watch } from 'lucide-react-native';
import { DateTime } from 'luxon';
import { prayerDay } from '../shared/core/prayer';
import { read, synchronize } from './services';
import { useApp } from './state';
import { useCompanion } from './companion';
import { refreshRecorder } from './recorder';
import { RecorderControl } from './RecorderControl';
import { ReadyForYou } from './ReadyForYou';
import { Body, Card, ErrorBox, Page, useColors, useT } from './ui';

export function HomeScreen({ navigation }: any) {
  const c = useColors(), t = useT(), cache = useQueryClient();
  const language = useApp(s => s.language), offline = useApp(s => s.offline);
  const ar = language.startsWith('ar'), row = ar ? 'row-reverse' : 'row';
  const [now, setNow] = useState(Date.now());
  const today = useQuery({ queryKey: ['today'], queryFn: () => read('/today') });
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => read('/settings') });
  const revision = useCompanion(s => s.revision);
  useEffect(() => { void cache.invalidateQueries({ queryKey: ['today'] }); }, [cache, revision]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer); }, []);
  const prayer = settings.data?.prayer;
  const zone = prayer?.timezone ?? settings.data?.preferences?.timezone ?? 'local';
  const date = DateTime.fromMillis(now).setZone(zone).setLocale(ar ? 'ar' : 'en');
  let next: any;
  if (prayer) try {
    next = [...prayerDay(prayer, date.toISODate()!).prayers, ...prayerDay(prayer, date.plus({ days: 1 }).toISODate()!).prayers]
      .find(p => p.name !== 'sunrise' && p.at && Date.parse(p.at) > now);
  } catch {}
  const priorities: any[] = today.data?.priorities ?? [];
  const upcoming: any[] = today.data?.upcoming ?? [];
  const focus = [...priorities, ...upcoming.filter(r => !priorities.some(p => p.id === r.id))].slice(0, 3);
  const sectionTitle = (text: string) => <Text accessibilityRole="header" style={{ fontSize: 19, fontWeight: '700', color: c.text, textAlign: ar ? 'right' : 'left', marginBottom: 12 }}>{text}</Text>;
  const tile = (label: string, detail: string, Icon: typeof FileText, onPress: () => void) => (
    <Pressable key={label} accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => ({ flexBasis: '47%', flexGrow: 1, minWidth: 140, padding: 16, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ flexDirection: row, alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}><Icon size={20} color={c.primary} /></View>
        <ArrowUpRight size={17} color={c.muted} />
      </View>
      <Text style={{ color: c.text, fontSize: 16, fontWeight: '700', textAlign: ar ? 'right' : 'left' }}>{label}</Text>
      <Body muted style={{ fontSize: 12, lineHeight: 18, marginTop: 5 }}>{detail}</Body>
    </Pressable>
  );
  return (
    <Page onRefresh={async () => { await Promise.allSettled([synchronize(), refreshRecorder()]); void cache.invalidateQueries(); }} refresh={today.isRefetching}>
      <View style={{ flexDirection: row, alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.primary, fontSize: 11, fontWeight: '800', letterSpacing: 2.5, textAlign: ar ? 'right' : 'left' }}>NEXUS</Text>
          <Text accessibilityRole="header" style={{ color: c.text, fontSize: 32, lineHeight: 42, fontWeight: '700', letterSpacing: -1, textAlign: ar ? 'right' : 'left', marginTop: 3 }}>{t('Your day, in focus.', 'يومك، بوضوح.')}</Text>
          <Text style={{ color: c.muted, fontSize: 13, marginTop: 3, textAlign: ar ? 'right' : 'left' }}>{date.toFormat('EEEE, d LLLL')}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Settings', 'الإعدادات')} onPress={() => navigation.navigate('Settings')}
          style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 16, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', marginStart: 8, opacity: pressed ? 0.6 : 1 })}><Settings size={21} color={c.text} /></Pressable>
      </View>
      {offline && <Body muted style={{ fontSize: 13, marginBottom: 12 }}>{t('Offline · your recordings stay on this phone until they sync.', 'غير متصل · تبقى تسجيلاتك على الهاتف حتى المزامنة.')}</Body>}
      <RecorderControl onWatch={() => navigation.navigate('Recorder', { section: 'watch' })} />
      <View style={{ flexDirection: row, flexWrap: 'wrap', gap: 12, marginBottom: 26 }}>
        {tile(t('Summaries', 'الملخصات'), t('Your conversations, organized', 'محادثاتك، منظّمة'), FileText, () => navigation.navigate('Recorder', { section: 'conversations' }))}
        {tile(t('Follow-ups', 'المتابعات'), t('Ideas and suggested to-dos', 'أفكار ومهام مقترحة'), ListChecks, () => navigation.navigate('Moments'))}
      </View>
      <View style={{ flexDirection: row, alignItems: 'center', justifyContent: 'space-between' }}>
        {sectionTitle(t('Up next', 'التالي في يومك'))}
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Saved')} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: c.primary, fontSize: 13, fontWeight: '600' }}>{t('See all', 'عرض الكل')}</Text></Pressable>
      </View>
      <Card style={{ padding: 6 }}>
        {focus.map((r, index) => (
          <Pressable key={r.id} accessibilityRole="button" onPress={() => navigation.navigate('SavedDetail', { id: r.id })}
            style={{ padding: 14, flexDirection: row, gap: 12, alignItems: 'center', borderTopWidth: index ? 1 : 0, borderColor: c.border }}>
            {r.event_at ? <CalendarDays size={20} color={c.primary} /> : <CheckCheck size={20} color={c.primary} />}
            <View style={{ flex: 1 }}><Body style={{ fontWeight: '600', fontSize: 15 }}>{r.title}</Body>{(r.due_at || r.event_at) && <Body muted style={{ fontSize: 12 }}>{DateTime.fromISO(r.due_at || r.event_at).setZone(zone).setLocale(ar ? 'ar' : 'en').toLocaleString(DateTime.DATETIME_MED)}</Body>}</View>
            <ChevronRight size={17} color={c.muted} style={{ transform: [{ scaleX: ar ? -1 : 1 }] }} />
          </Pressable>
        ))}
        {!focus.length && <View style={{ padding: 14 }}><Body style={{ fontWeight: '600' }}>{today.isLoading ? t('Loading your day…', 'جارٍ تحميل يومك…') : today.error ? t('Your day is unavailable', 'تعذّر تحميل يومك') : t('A little breathing room.', 'متسع لالتقاط الأنفاس.')}</Body><Body muted style={{ fontSize: 13 }}>{t('Your saved commitments and upcoming plans appear here.', 'تظهر هنا التزاماتك المحفوظة وخططك القادمة.')}</Body></View>}
      </Card>
      <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Prayer')}>
        <Card style={{ flexDirection: row, gap: 14, alignItems: 'center', padding: 18, backgroundColor: c.soft, borderColor: c.soft }}>
          <Sun size={24} color={c.primary} />
          <View style={{ flex: 1 }}><Body muted style={{ fontSize: 11 }}>{t('NEXT PRAYER', 'الصلاة القادمة')}</Body><Body style={{ fontWeight: '700', textTransform: 'capitalize' }}>{next ? `${t(next.name, ({ fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' } as Record<string, string>)[next.name])} · ${DateTime.fromISO(next.at).setZone(zone).setLocale(ar ? 'ar' : 'en').toFormat('h:mm a')}` : t('Set up prayer times', 'إعداد أوقات الصلاة')}</Body></View>
          <ChevronRight size={18} color={c.primary} style={{ transform: [{ scaleX: ar ? -1 : 1 }] }} />
        </Card>
      </Pressable>
      <ReadyForYou navigation={navigation} />
      <View style={{ marginTop: 8 }}>{sectionTitle(t('Everything you need', 'كل ما تحتاجه'))}</View>
      <View style={{ flexDirection: row, flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
        {[
          [t('Ask Nexus', 'اسأل Nexus'), Sparkles, 'Companion'], [t('Reminders', 'التذكيرات'), Bell, 'Reminders'],
          [t('Worship', 'العبادة'), Moon, 'Worship'], [t('Quran', 'القرآن'), BookOpen, 'Quran'],
          [t('Learning', 'التعلّم'), BookOpen, 'Learning'], [t('Reports', 'التقارير'), FileText, 'Reports'],
          [t('Daily alerts', 'تنبيهات يومية'), Sun, 'Autopilot'], [t('Your watch', 'ساعتك'), Watch, 'Recorder'],
        ].map(([label, Icon, route]: any) => <Pressable key={route} accessibilityRole="button" onPress={() => navigation.navigate(route, route === 'Recorder' ? { section: 'watch' } : undefined)}
          style={({ pressed }) => ({ flexBasis: '47%', flexGrow: 1, minWidth: 140, minHeight: 60, flexDirection: row, alignItems: 'center', gap: 10, padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.65 : 1 })}>
          <Icon size={19} color={c.primary} /><Text style={{ flex: 1, color: c.text, fontSize: 14, fontWeight: '600', textAlign: ar ? 'right' : 'left' }}>{label}</Text>
        </Pressable>)}
      </View>
      <ErrorBox error={today.error} />
    </Page>
  );
}
