import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, Alert } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Watch, Server, Play, Square } from 'lucide-react-native';
import { DateTime } from 'luxon';
import { Native } from './native';
import { RecorderControl } from './RecorderControl';
import { useApp } from './state';
import { read, request } from './services';
import { startCompanion } from './companion';
import {
  useRecorder,
  refreshRecorder,
  configureRecorder,
  playChunks,
  stopPlaying,
  duration,
  bytes,
  watchInstallInfo,
  installOnWatch,
  type RecorderStatus,
  type WatchInstallStep,
  type WatchInstallResult,
} from './recorder';
import {
  Page,
  Heading,
  Card,
  Title,
  Body,
  Button,
  Input,
  Select,
  ErrorBox,
  Tag,
  useColors,
  useT,
} from './ui';

const time = (iso: string | number) =>
  (typeof iso === 'number' ? DateTime.fromMillis(iso) : DateTime.fromISO(iso)).toFormat('HH:mm');

/** The always-on recorder: phone microphone, Galaxy Watch second mic, server transcription. */
export function RecorderScreen({ navigation, route }: any) {
  const t = useT(), c = useColors(), cache = useQueryClient();
  const ar = useApp(s => s.language).startsWith('ar');
  const { status, partial, lines, level, noise, speech, playing } = useRecorder();
  const [busy, setBusy] = useState(''), [error, setError] = useState<unknown>(null), [date, setDate] = useState('');
  const [section, setSection] = useState('conversations'), [showDraft, setShowDraft] = useState(false);
  useEffect(() => {
    if (['conversations', 'watch', 'settings'].includes(route?.params?.section)) setSection(route.params.section);
  }, [route?.params?.section]);
  useEffect(() => { void refreshRecorder().catch(setError); }, []);
  const server = useQuery({ queryKey: ['audio-status'], queryFn: () => request('/audio/status'), refetchInterval: 15000, enabled: section === 'settings' });
  const day = useQuery({ queryKey: ['audio-day', date], queryFn: () => read(`/audio/day${date ? `?date=${date}` : ''}`),
    enabled: section === 'conversations' && (!date || /^\d{4}-\d{2}-\d{2}$/.test(date)), refetchInterval: 20000 });
  async function act(key: string, fn: () => Promise<any>) {
    setBusy(key); setError(null);
    try { await fn(); await refreshRecorder(); void cache.invalidateQueries({ queryKey: ['audio-day'] }); void cache.invalidateQueries({ queryKey: ['audio-status'] }); }
    catch (e) { setError(e); } finally { setBusy(''); }
  }
  const config = status?.config;
  const paused = (config?.pausedUntil ?? 0) > Date.now();
  const quiet = !status?.quietHours?.configured || status.quietHours.active;
  return (
    <Page onRefresh={async () => { await refreshRecorder().catch(() => {}); void cache.invalidateQueries(); }}>
      <Heading title={t('Record', 'التسجيل')} subtitle={t('Your conversations, remembered.', 'محادثاتك، محفوظة.')} />
      <RecorderControl compact={section !== 'conversations'} onOpen={() => { setSection('conversations'); navigation.setParams({ section: 'conversations' }); }} onWatch={() => { setSection('watch'); navigation.setParams({ section: 'watch' }); }} />
      <View accessibilityRole="tablist" style={{ flexDirection: ar ? 'row-reverse' : 'row', backgroundColor: c.surface, padding: 5, borderRadius: 18, borderWidth: 1, borderColor: c.border, gap: 4, marginBottom: 20 }}>
        {[
          ['conversations', t('Summaries', 'الملخصات')], ['watch', t('Watch', 'الساعة')], ['settings', t('Settings', 'الإعدادات')],
        ].map(([id, label]) => <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: section === id }}
          onPress={() => { setSection(id); navigation.setParams({ section: id }); }}
          style={{ flex: 1, minHeight: 46, padding: 10, borderRadius: 13, justifyContent: 'center', backgroundColor: section === id ? c.soft : c.surface }}>
          <Text style={{ color: section === id ? c.primary : c.muted, fontSize: 14, fontWeight: '700', textAlign: 'center' }}>{label}</Text>
        </Pressable>)}
      </View>
      <ErrorBox error={error} />
      {section === 'conversations' && <>
        <TodayCard status={status} day={day.data} date={date} setDate={setDate} navigation={navigation}
          playing={playing} onClose={() => act('close', () => request('/audio/conversations/close', {}))} closing={busy === 'close'} />
        <ErrorBox error={day.error} />
        {config?.enabled && status?.running && !paused && !quiet && <Button secondary title={t('Pause for an hour', 'إيقاف لمدة ساعة')} busy={busy === 'p60'} onPress={() => act('p60', () => Native.recorderPause(60))} />}
        {status?.running && status.recording && !paused && !quiet && <LevelMeter level={level} noise={noise} speech={speech} />}
        {config?.liveDraft !== false && status?.running && <Button secondary title={showDraft ? t('Hide live transcript', 'إخفاء النص المباشر') : t('Show live transcript', 'عرض النص المباشر')} onPress={() => setShowDraft(!showDraft)} />}
      {showDraft && config?.liveDraft !== false && status?.running && (
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Title>{t('Live draft (on this phone)', 'مسودة مباشرة (على الهاتف)')}</Title>
            {status.live?.detected ? <Tag text={status.live.detected} /> : null}
          </View>
          {!status.liveSupported || (status.live && !['ready', 'listening'].includes(status.live.status)) ? (
            <Body muted>
              {status.live?.status && status.live.status !== 'off'
                ? status.live.status
                : t('This phone cannot produce a live draft; the server transcript is still made.',
                    'لا يستطيع هذا الهاتف إنشاء مسودة مباشرة؛ ما زال الخادم ينشئ النص.')}
            </Body>
          ) : null}
          {lines.slice(-8).map((l, i) => (
            <Body key={`${l.at}-${i}`}>
              <Text style={{ color: c.muted }}>{time(l.at)} </Text>
              {l.text}
            </Body>
          ))}
          {partial ? <Body muted>{partial}…</Body> : null}
          {!lines.length && !partial && (
            <Body muted>{t('Speech appears here as it is heard.', 'يظهر الكلام هنا عند سماعه.')}</Body>
          )}
        </Card>
      )}

      </>}
      {section === 'watch' && <WatchCard status={status} onMode={mode => act('watch', () => configureRecorder({ watchMode: mode as any }))} />}
      {section === 'settings' && <>
        <Card>
          <Title>{t('Quiet hours', 'ساعات الهدوء')}</Title>
          <Body muted>{status?.quietHours?.configured
            ? status.quietHours.start === status.quietHours.end ? t('Quiet hours are disabled in your server settings.', 'ساعات الهدوء معطلة في إعدادات الخادم.') : `${status.quietHours.start}–${status.quietHours.end} · ${status.quietHours.timezone}`
            : t('Waiting for your server schedule to sync.', 'بانتظار مزامنة جدول الخادم.')}</Body>
          <Body muted>{t('Both microphones follow this schedule, including the watch in independent mode.', 'يتبع الميكروفونان هذا الجدول، بما في ذلك الساعة في الوضع المستقل.')}</Body>
        </Card>
        <SettingsCard status={status} onChange={patch => act('settings', () => configureRecorder(patch))} />
        <TranscriptionSettings />
        <QueueCard status={status} busy={busy === 'upload'} onUpload={() => act('upload', () => Native.recorderUploadNow())} />
        <ServerCard data={server.data} error={server.error} />
        <Card>
          <Title>{t('Keep it running', 'إبقاؤه يعمل')}</Title>
          <Body muted>{t('Allow background battery use to reduce interruptions. After a restart, tap the Nexus notification or open the app to resume.', 'اسمح باستخدام البطارية في الخلفية لتقليل الانقطاعات. بعد إعادة التشغيل، اضغط إشعار Nexus أو افتح التطبيق للاستئناف.')}</Body>
          <Button secondary title={t('Battery settings', 'إعدادات البطارية')} onPress={() => Native.batterySettings()} />
          <Button secondary title={t('App permissions', 'أذونات التطبيق')} onPress={() => Native.openAppSettings()} />
        </Card>
      </>}
    </Page>
  );
}

function LevelMeter({ level, noise, speech }: { level: number; noise: number; speech: boolean }) {
  const c = useColors();
  const pct = (db: number) => `${Math.max(2, Math.min(100, ((db + 80) / 70) * 100))}%` as const;
  return (
    <View style={{ marginTop: 12, marginBottom: 4 }}>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: c.soft, overflow: 'hidden' }}>
        <View style={{ height: 10, width: pct(level), backgroundColor: speech ? c.primary : c.muted }} />
        <View style={{ position: 'absolute', left: pct(noise), top: 0, bottom: 0, width: 2, backgroundColor: c.text, opacity: 0.4 }} />
      </View>
      <Text style={{ fontSize: 12, color: c.muted, marginTop: 4 }}>
        {speech ? 'Speech' : 'Quiet'} · {Math.round(level)} dB · noise {Math.round(noise)} dB
      </Text>
    </View>
  );
}

function TodayCard({ status, day, date, setDate, navigation, playing, onClose, closing }: any) {
  const t = useT(), c = useColors();
  const [chooseDate, setChooseDate] = useState(false), [exporting, setExporting] = useState('');
  const exportPdf = async (id: string, share: boolean) => {
    setExporting(id + (share ? ':share' : ':open'));
    try {
      await Native.exportConversationReport(id, share);
    } catch (e: any) {
      Alert.alert(t('PDF report', 'تقرير PDF'), e.message);
    } finally {
      setExporting('');
    }
  };
  const q: RecorderStatus['queue'] | undefined = status?.queue;
  const conversations: any[] = day?.conversations ?? [];
  const chunks: any[] = day?.chunks ?? [];
  return (
    <>
      <Card>
        <Title>{date || t('Today’s conversations', 'محادثات اليوم')}</Title>
        {q && !date && (
          <Body>
            {duration(q.todayMs)} {t('recorded', 'مسجل')} · {duration(q.todaySpeechMs)} {t('speech', 'كلام')}
            {q.todayWatchChunks ? ` · ${q.todayWatchChunks} ${t('watch clips', 'مقاطع ساعة')}` : ''}
          </Body>
        )}
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: chooseDate }} onPress={() => setChooseDate(!chooseDate)} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ color: c.primary, fontSize: 13, fontWeight: '600' }}>{chooseDate ? t('Close date filter', 'إغلاق فلتر التاريخ') : t('Choose another day', 'اختيار يوم آخر')}</Text>
        </Pressable>
        {chooseDate && <>
          <Input label={t('Date · YYYY-MM-DD', 'التاريخ · YYYY-MM-DD')} value={date} onChangeText={setDate} />
          {date && <Button secondary title={t('Back to today', 'العودة إلى اليوم')} onPress={() => { setDate(''); setChooseDate(false); }} />}
        </>}
        {!date && conversations.some(cv => cv.status === 'open') && (
          <Button secondary busy={closing} title={t('End the current conversation now', 'إنهاء المحادثة الحالية الآن')} onPress={onClose} />
        )}
      </Card>
      {conversations.map(cv => {
        const ids = chunks.filter(ch => ch.conversation_id === cv.id && ch.source === 'phone' && ch.storage !== 'pruned').map(ch => ch.id);
        const isPlaying = playing && chunks.some(ch => ch.id === playing && ch.conversation_id === cv.id);
        const recordId = cv.report_record_id ?? cv.digest_record_id ?? cv.partsDetail?.find((p: any) => p.record_id)?.record_id;
        const writing = cv.report_status === 'queued' || cv.report_status === 'processing';
        return (
          <Card key={cv.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Title>{cv.title || (cv.status === 'open' ? t('Conversation in progress', 'محادثة جارية') : t('Conversation', 'محادثة'))}</Title>
                <Body muted>
                  {time(cv.started_at)}–{time(cv.ended_at)} · {duration(cv.speech_ms)} {t('speech', 'كلام')}
                  {cv.languages?.length ? ` · ${cv.languages.join(', ')}` : ''}
                </Body>
              </View>
              {ids.length > 0 && (
                <Pressable accessibilityRole="button" accessibilityLabel={isPlaying ? 'Stop' : 'Play'}
                  onPress={() => (isPlaying ? stopPlaying() : playChunks(ids))} style={{ padding: 10 }}>
                  {isPlaying ? <Square size={22} color={c.primary} /> : <Play size={22} color={c.primary} />}
                </Pressable>
              )}
            </View>
            {cv.summary ? <Body>{cv.summary}</Body> : (
              <Body muted>
                {cv.status === 'open'
                  ? t('Nexus writes one report when the conversation ends.', 'يكتب Nexus تقريرًا واحدًا عند انتهاء المحادثة.')
                  : writing
                  ? t('Writing the report… this can take a few minutes.', 'جارٍ كتابة التقرير… قد يستغرق بضع دقائق.')
                  : t('Transcribing and organizing…', 'جارٍ التفريغ والتنظيم…')}
              </Body>
            )}
            {cv.keyPoints?.slice(0, 5).map((point: string, i: number) => (
              <Body key={i} style={{ marginTop: 4 }}>• {point}</Body>
            ))}
            {cv.report_status === 'transcript_only' && cv.report_error ? (
              <Body muted style={{ fontSize: 12, marginTop: 6 }}>{cv.report_error}</Body>
            ) : null}
            {cv.suggestions?.map((r: any) => (
              <Pressable key={r.id} onPress={() => navigation.navigate('SavedDetail', { id: r.id })}>
                <Body style={{ color: c.primary, marginTop: 6 }}>→ {r.title}</Body>
              </Pressable>
            ))}
            {cv.suggestions?.length ? (
              <Body muted style={{ fontSize: 12 }}>
                {t('Suggested from speech · review before committing', 'مقترح من الكلام · راجعه قبل الالتزام')}
              </Body>
            ) : null}
            {cv.pdf && cv.status !== 'open' && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Button title={t('Open PDF report', 'فتح تقرير PDF')} busy={exporting === cv.id + ':open'}
                    disabled={!!exporting} onPress={() => exportPdf(cv.id, false)} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button secondary title={t('Share PDF', 'مشاركة PDF')} busy={exporting === cv.id + ':share'}
                    disabled={!!exporting} onPress={() => exportPdf(cv.id, true)} />
                </View>
              </View>
            )}
            {recordId && (
              <Button secondary title={cv.report_record_id ? t('Open report', 'فتح التقرير') : t('Open transcript', 'فتح النص')}
                onPress={() => navigation.navigate('SavedDetail', { id: recordId })} />
            )}
            {recordId && (
              <Button secondary title={t('Ask about this conversation', 'اسأل عن هذه المحادثة')}
                onPress={async () => {
                  await startCompanion('Help me understand this conversation and its follow-ups.', recordId);
                  navigation.navigate('Companion');
                }} />
            )}
          </Card>
        );
      })}
      {!conversations.length && (
        <Body muted>{t('No conversations yet for this day.', 'لا توجد محادثات لهذا اليوم بعد.')}</Body>
      )}
    </>
  );
}

function QueueCard({ status, busy, onUpload }: { status: RecorderStatus | null; busy: boolean; onUpload: () => void }) {
  const t = useT();
  const q = status?.queue;
  if (!q) return null;
  return (
    <Card>
      <Title>{t('Upload queue', 'قائمة الرفع')}</Title>
      <Body>
        {q.pending?.count ?? 0} {t('waiting', 'بالانتظار')} · {q.uploaded?.count ?? 0} {t('on the server', 'على الخادم')}
        {q.rejected?.count ? ` · ${q.rejected.count} ${t('parked', 'معلقة')}` : ''}
      </Body>
      <Body muted>
        {t('On this phone: ', 'على الهاتف: ')}{bytes(q.localBytes)}
        {q.lastUploadAt ? ` · ${t('last upload', 'آخر رفع')} ${time(q.lastUploadAt)}` : ''}
      </Body>
      {q.lastError ? <Body muted>{q.lastError}</Body> : null}
      <Button secondary busy={busy} title={t('Upload now', 'ارفع الآن')} onPress={onUpload} />
    </Card>
  );
}

function ServerCard({ data, error }: { data: any; error: unknown }) {
  const t = useT(), c = useColors();
  const tr = data?.transcriber, st = data?.storage;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Server size={20} color={c.primary} />
        <Title>{t('Nexus server', 'خادم Nexus')}</Title>
      </View>
      <ErrorBox error={error} />
      {tr && (
        <Body>
          {t('Transcription: ', 'التفريغ: ')}
          {tr.state === 'ready' || tr.state === 'busy'
            ? `${tr.model ?? ''} · ${tr.device ?? ''}${tr.lastRealtimeFactor ? ` · ${tr.lastRealtimeFactor.toFixed(1)}× ${t('real time', 'الوقت الفعلي')}` : ''}`
            : tr.state === 'stopped' ? t('ready (starts when audio arrives)', 'جاهز (يبدأ عند وصول الصوت)') : `${tr.state} · ${tr.detail ?? ''}`}
        </Body>
      )}
      {data && (
        <Body muted>
          {t('Waiting to transcribe: ', 'بانتظار التفريغ: ')}{duration(data.backlogMs)}
          {data.backlogEtaMs ? ` · ${t('about', 'حوالي')} ${duration(data.backlogEtaMs)}` : ''}
          {data.queue?.failed?.count ? ` · ${data.queue.failed.count} ${t('failed', 'فشل')}` : ''}
        </Body>
      )}
      {st && (
        <Body muted>
          {t('Audio archive: ', 'أرشيف الصوت: ')}
          {st.directory
            ? st.writable ? `${t('folder', 'مجلد')}${st.freeBytes ? ` · ${bytes(st.freeBytes)} ${t('free', 'متاح')}` : ''}`
              : t('folder unreachable — saving in the database', 'المجلد غير متاح — الحفظ في قاعدة البيانات')
            : t('database (no folder configured)', 'قاعدة البيانات (لا مجلد)')}
        </Body>
      )}
    </Card>
  );
}

function WatchCard({ status, onMode }: { status: RecorderStatus | null; onMode: (mode: string) => void }) {
  const t = useT(), c = useColors();
  const w = status?.watch;
  const fresh=!!w?.receivedAt&&Date.now()-w.receivedAt<120000;
  const seen = w?.receivedAt ? DateTime.fromMillis(w.receivedAt).toRelative() : null;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Watch size={20} color={c.primary} />
        <Title>{t('Galaxy Watch', 'ساعة Galaxy')}</Title>
      </View>
      {w ? (
        <>
          <Body>
            {!fresh?t('Watch status is out of date','حالة الساعة غير محدثة'):w.recording ? t('Listening', 'تستمع') : w.reason || (w.armed ? t('Armed', 'جاهزة') : t('Off', 'متوقفة'))}
            {w.battery >= 0 ? ` · ${w.battery}%${w.charging ? ' ⚡' : ''}` : ''}
          </Body>
          <Body muted>
            {w.clipsToday ?? 0} {t('clips today', 'مقاطع اليوم')}
            {w.pendingClips ? ` · ${w.pendingClips} ${t('still on the watch', 'ما زالت على الساعة')}` : ''}
            {seen ? ` · ${t('seen', 'آخر ظهور')} ${seen}` : ''}
          </Body>
          <Body muted>{fresh&&status?.watchCommandId&&w.receivedPhoneCommandId===status.watchCommandId?t('Watch received the current phone controls. Recording status is shown above.','استلمت الساعة إعدادات التحكم الحالية. حالة التسجيل ظاهرة بالأعلى.'):t('Waiting for the watch to acknowledge the current controls. Use local Stop on the watch if disconnected.','بانتظار تأكيد الساعة لإعدادات التحكم. استخدم إيقاف التسجيل على الساعة عند انقطاع الاتصال.')}</Body>
        </>
      ) : (
        <Body muted>
          {t('Install Nexus on your watch from here. Its microphone then follows this recorder over Bluetooth.',
            'ثبّت Nexus على ساعتك من هنا، ثم يتبع ميكروفونها هذا المسجل عبر البلوتوث.')}
        </Body>
      )}
      <WatchInstall hasWatchApp={!!w} />
      <Select
        label={t('Watch microphone', 'ميكروفون الساعة')}
        value={status?.config.watchMode ?? 'follow'}
        options={[
          { value: 'smart', label: t('Smart: watch helps when phone audio is weak or unavailable', 'ذكي: تساعد الساعة عند ضعف صوت الهاتف أو انقطاعه') },
          { value: 'follow', label: t('Follow the phone recorder', 'يتبع مسجل الهاتف') },
          { value: 'always', label: t('Independent of phone (still follows quiet hours)', 'مستقل عن الهاتف (يلتزم بساعات الهدوء)') },
          { value: 'off', label: t('Off', 'متوقف') },
        ]}
        onChange={onMode}
      />
    </Card>
  );
}

/**
 * The watch app travels inside this phone APK. The phone pairs with the watch's Wireless debugging
 * (6-digit code, first time only) and installs it; no computer is needed.
 */
function WatchInstall({ hasWatchApp }: { hasWatchApp: boolean }) {
  const t = useT(), c = useColors();
  const qc = useQueryClient();
  const info = useQuery({ queryKey: ['watch-install'], queryFn: watchInstallInfo, refetchInterval: 60_000 });
  const [open, setOpen] = useState(false);
  const [pairAgain, setPairAgain] = useState(false);
  const [manual, setManual] = useState(false);
  const [code, setCode] = useState('');
  const [address, setAddress] = useState('');
  const [step, setStep] = useState<WatchInstallStep | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<WatchInstallResult | null>(null);
  const i = info.data;
  if (!i?.bundled) return null;
  const bundled = i.bundled;
  const current = i.watch && i.watch.versionCode >= bundled.versionCode;
  const needsCode = !i.paired || pairAgain;
  const label = !hasWatchApp && !i.installedAt ? t('Install on watch', 'التثبيت على الساعة') : t('Update watch', 'تحديث الساعة');

  const phase = (s: WatchInstallStep) =>
    ({
      searching: t('Looking for the watch’s pairing screen…', 'البحث عن شاشة الإقران في الساعة…'),
      pairing: t('Pairing with the watch…', 'الإقران مع الساعة…'),
      paired: t('Paired with the watch', 'تم الإقران مع الساعة'),
      connecting: t('Connecting to the watch…', 'الاتصال بالساعة…'),
      locating: t('Pairing saved. Finding the watch connection automatically… Keep the watch awake on Wireless debugging.',
        'تم حفظ الإقران. جارٍ العثور على اتصال الساعة تلقائيًا… أبقِ الساعة مستيقظة في شاشة التصحيح اللاسلكي.'),
      checking: t('Checking the watch…', 'فحص الساعة…'),
      installing: `${t('Installing on the watch', 'التثبيت على الساعة')} ${s.percent ?? 0}%`,
      finishing: t('Allowing the microphone and opening Nexus on the watch…', 'السماح بالميكروفون وفتح Nexus على الساعة…'),
      done: t('Done', 'تم'),
    })[s.phase];

  const go = async () => {
    setBusy(true);
    setError('');
    setResult(null);
    setStep(null);
    try {
      const r = await installOnWatch(needsCode ? code : '', manual ? address : '', s => {
        setStep(s);
        if (s.phase === 'paired') {
          // Pairing survives a later connection/install failure. A retry uses the connection port,
          // not the expired pairing code and port.
          setCode('');
          setAddress('');
          setPairAgain(false);
          void qc.invalidateQueries({ queryKey: ['watch-install'] });
        }
      });
      setResult(r);
      setCode('');
      setPairAgain(false);
      setManual(false);
      setOpen(false);
      void refreshRecorder().catch(() => {});
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      await qc.invalidateQueries({ queryKey: ['watch-install'] });
      setBusy(false);
      setStep(null);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <Body muted>
        {t('This phone carries watch app', 'يحمل هذا الهاتف تطبيق الساعة')} {bundled.versionName}
        {i.watch ? ` · ${t('watch has', 'على الساعة')} ${i.watch.versionName}` : ''}
      </Body>
      {result ? (
        <Body>
          {result.installed
            ? `${t('Nexus', 'Nexus')} ${result.versionName} ${t('is on the watch.', 'مثبت على الساعة.')} `
            : t('The watch already has this version or a newer one. ', 'الساعة لديها هذا الإصدار أو إصدار أحدث بالفعل. ')}
          {result.needsWatchSetup
            ? t('Open Nexus on the watch, tap Start watch mic and allow the microphone. ', 'افتح Nexus على الساعة واضغط بدء ميكروفون الساعة واسمح بالميكروفون. ')
            : ''}
          {result.wirelessDebuggingOff
            ? t('Wireless debugging was switched off again; you can turn the watch’s Wi-Fi off.',
                'تم إيقاف تصحيح الأخطاء اللاسلكي؛ يمكنك إيقاف Wi-Fi في الساعة.')
            : t('Check that Wireless debugging is off on the watch; you can then turn its Wi-Fi off.',
                'تأكد من إيقاف تصحيح الأخطاء اللاسلكي على الساعة؛ يمكنك بعدها إيقاف Wi-Fi.')}
        </Body>
      ) : null}
      {!open ? (
        <Button title={current ? t('Set up watch again', 'إعداد الساعة من جديد') : label} secondary disabled={i.busy}
          icon={<Watch size={16} color={c.primary} />} onPress={() => setOpen(true)} />
      ) : (
        <View style={{ gap: 8 }}>
          {needsCode ? (
            <>
              <Body>
                {t('1. On the watch: Settings → Developer options → turn on ADB debugging and Wireless debugging, then tap “Pair new device”.',
                  '١. في الساعة: الإعدادات ← خيارات المطور ← شغّل تصحيح ADB والتصحيح اللاسلكي، ثم اضغط «إقران جهاز جديد».')}
              </Body>
              <Body muted>
                {t('No Developer options? Settings → About watch → Software information → tap Software version until developer mode turns on.',
                  'لا توجد خيارات المطور؟ الإعدادات ← حول الساعة ← معلومات البرنامج ← اضغط إصدار البرنامج حتى يتم تشغيل وضع المطور.')}
              </Body>
              <Body>{t('2. Type the 6-digit code the watch shows:', '٢. اكتب الرمز المكوّن من ٦ أرقام الظاهر في الساعة:')}</Body>
              <Input label={t('Pairing code', 'رمز الإقران')} value={code} onChangeText={v => setCode(v.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad" placeholder="123456" />
            </>
          ) : (
            <Body>
              {t('Your pairing is saved. Leave Wireless debugging on and return to its main screen on the watch. Then tap below; no new code is needed.',
                'تم حفظ الإقران. اترك التصحيح اللاسلكي مفعّلًا وعُد إلى شاشته الرئيسية على الساعة. ثم اضغط أدناه؛ لا حاجة لرمز جديد.')}
            </Body>
          )}
          <Body muted>{t('Keep the phone and watch on the same Wi-Fi and Nexus open until setup finishes.', 'أبقِ الهاتف والساعة على نفس شبكة Wi-Fi وتطبيق Nexus مفتوحًا حتى يكتمل الإعداد.')}</Body>
          {manual ? (
            <Input label={needsCode ? t('Pairing address on the watch', 'عنوان الإقران في الساعة') : t('IP address & port on the watch', 'عنوان IP والمنفذ في الساعة')}
              value={address} onChangeText={setAddress} keyboardType="numbers-and-punctuation" placeholder="192.168.1.20:37123"
              hint={needsCode
                ? t('Use the address on Pair new device.', 'استخدم العنوان في شاشة إقران جهاز جديد.')
                : t('Use the IP address & port on Wireless debugging, not Pair new device.', 'استخدم عنوان IP والمنفذ في شاشة التصحيح اللاسلكي، وليس إقران جهاز جديد.')} />
          ) : null}
          {busy && step ? <Body>{phase(step)}</Body> : null}
          {error ? <Body style={{ color: c.danger ?? '#b91c1c' }}>{error}</Body> : null}
          <Button title={needsCode ? t('Pair & install', 'إقران وتثبيت') : !i.installedAt ? t('Connect & install', 'اتصال وتثبيت') : label} busy={busy}
            disabled={i.busy || (needsCode && code.length !== 6)} onPress={go} />
          {busy && step && ['searching', 'connecting', 'locating'].includes(step.phase) ? (
            <Button title={t('Cancel search', 'إلغاء البحث')} secondary onPress={() => Native.watchInstallCancel()} />
          ) : null}
          {!busy ? (
            <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
              {!manual ? (
                <Pressable onPress={() => setManual(true)}>
                  <Text style={{ color: c.primary }}>{t('Advanced: enter address manually', 'متقدم: إدخال العنوان يدويًا')}</Text>
                </Pressable>
              ) : null}
              {!needsCode ? (
                <Pressable onPress={() => { setPairAgain(true); setAddress(''); setError(''); }}>
                  <Text style={{ color: c.primary }}>{t('Pair again', 'إقران من جديد')}</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => { setOpen(false); setError(''); }}>
                <Text style={{ color: c.muted }}>{t('Cancel', 'إلغاء')}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

function SettingsCard({ status, onChange }: { status: RecorderStatus | null; onChange: (patch: any) => void }) {
  const t = useT();
  const cfg = status?.config;
  if (!cfg) return null;
  const onOff = [{ value: 'true', label: t('On', 'تشغيل') }, { value: 'false', label: t('Off', 'إيقاف') }];
  return (
    <Card>
      <Title>{t('Recording settings', 'إعدادات التسجيل')}</Title>
      <Select label={t('Classification of new recordings', 'تصنيف التسجيلات الجديدة')} value={cfg.classification}
        options={[{ value: 'personal', label: t('Personal', 'شخصي') }, { value: 'family', label: t('Family', 'عائلي') },
          { value: 'professional', label: t('Work', 'عمل') }]}
        onChange={v => onChange({ classification: v })} />
      <Select label={t('Live draft on this phone', 'مسودة مباشرة على الهاتف')} value={String(cfg.liveDraft)} options={onOff}
        onChange={v => onChange({ liveDraft: v === 'true' })} />
      <Select label={t('Live draft languages', 'لغات المسودة المباشرة')} value={cfg.liveLanguages}
        options={[{ value: 'auto', label: t('Automatic (English + Arabic)', 'تلقائي (الإنجليزية + العربية)') },
          { value: 'en-US', label: 'English' }, { value: 'ar-EG', label: 'العربية (مصر)' }, { value: 'ar-SA', label: 'العربية (السعودية)' },
          { value: 'en-US,ar-EG', label: 'English + العربية (مصر)' }]}
        onChange={v => onChange({ liveLanguages: v })} />
      <Select label={t('Keep quiet periods as audio', 'حفظ فترات الهدوء كصوت')} value={String(cfg.keepSilence)}
        options={[{ value: 'false', label: t('No — only speech (recommended)', 'لا — الكلام فقط (موصى به)') },
          { value: 'true', label: t('Yes — everything, uses more space', 'نعم — كل شيء، يستهلك مساحة أكبر') }]}
        onChange={v => onChange({ keepSilence: v === 'true' })} />
      <Select label={t('Upload over', 'الرفع عبر')} value={String(cfg.wifiOnly)}
        options={[{ value: 'false', label: t('Any connection', 'أي اتصال') }, { value: 'true', label: t('Wi-Fi only', 'Wi-Fi فقط') }]}
        onChange={v => onChange({ wifiOnly: v === 'true' })} />
      <Select label={t('Keep a copy on the phone after upload', 'الاحتفاظ بنسخة على الهاتف بعد الرفع')} value={String(cfg.localKeepDays)}
        options={[0, 1, 2, 7, 30].map(d => ({ value: String(d), label: d === 0 ? t('No', 'لا') : `${d} ${t('days', 'أيام')}` }))}
        onChange={v => onChange({ localKeepDays: Number(v) })} />
      <Select label={t('Audio quality', 'جودة الصوت')} value={String(cfg.bitRate)}
        options={[{ value: '32000', label: '32 kbps · ' + t('smallest', 'الأصغر') }, { value: '48000', label: '48 kbps · ' + t('recommended', 'موصى به') },
          { value: '64000', label: '64 kbps · ' + t('best', 'الأفضل') }]}
        onChange={v => onChange({ bitRate: Number(v) })} />
      <Select label={t('Microphone tuning', 'ضبط الميكروفون')} value={cfg.micSource}
        options={[{ value: 'voice_recognition', label: t('Speech (recommended)', 'الكلام (موصى به)') },
          { value: 'mic', label: t('Standard', 'قياسي') }, { value: 'camcorder', label: t('Room / far voices', 'الغرفة / الأصوات البعيدة') },
          { value: 'unprocessed', label: t('Unprocessed', 'دون معالجة') }]}
        onChange={v => onChange({ micSource: v })} />
    </Card>
  );
}

function TranscriptionSettings() {
  const t = useT();
  const settings = useQuery({ queryKey: ['audio-settings'], queryFn: () => request('/audio/settings') });
  const [vocabulary, setVocabulary] = useState<string | null>(null);
  const [languages, setLanguages] = useState<string | null>(null);
  const [saved, setSaved] = useState(''), [error, setError] = useState<unknown>(null);
  return (
    <Card>
      <Title>{t('Server transcription', 'التفريغ على الخادم')}</Title>
      <Input multiline label={t('Names and words to recognize', 'أسماء وكلمات للتعرف عليها')}
        value={vocabulary ?? settings.data?.vocabulary ?? ''} onChangeText={setVocabulary}
        hint={t('People, places and terms you use often, comma-separated. Helps Whisper spell them.',
          'أشخاص وأماكن ومصطلحات تستخدمها كثيرًا، مفصولة بفواصل. تساعد Whisper على كتابتها.')} />
      <Input label={t('Languages (codes)', 'اللغات (رموز)')} value={languages ?? settings.data?.languages?.join(',') ?? ''}
        onChangeText={setLanguages} hint="ar,en" />
      <ErrorBox error={error || settings.error} />
      <Button secondary title={t('Save', 'حفظ')} onPress={async () => {
        setError(null);
        try {
          await request('/audio/settings', {
            vocabulary: vocabulary ?? settings.data?.vocabulary ?? '',
            languages: (languages ?? settings.data?.languages?.join(',') ?? '').replace(/\s/g, ''),
          }, 'PUT');
          setSaved(t('Saved', 'تم الحفظ'));
          void settings.refetch();
        } catch (e) { setError(e); }
      }} />
      {saved ? <Body muted>{saved}</Body> : null}
    </Card>
  );
}
