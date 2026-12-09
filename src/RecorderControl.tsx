import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { ArrowUpRight, Mic, Moon, Pause, Play, Square, Watch } from 'lucide-react-native';
import { useApp } from './state';
import { Native } from './native';
import { duration, refreshRecorder, startRecorder, useRecorder } from './recorder';
import { recorderPresentation } from './recorderPresentation';
import { ErrorBox, useColors, useT } from './ui';

function useCaptureControl() {
  const status = useRecorder(s => s.status);
  const busy = useRecorder(s => s.controlBusy);
  const [error, setError] = useState<unknown>(null);
  async function act(action: 'start' | 'resume' | 'pause' | 'stop') {
    if (useRecorder.getState().controlBusy) return;
    useRecorder.setState({ controlBusy: true });
    setError(null);
    try {
      if (action === 'start' || action === 'resume') await startRecorder();
      else if (action === 'pause') await Native.recorderPause(15);
      else await Native.recorderStop();
      await refreshRecorder();
    } catch (e) { setError(e); }
    finally { useRecorder.setState({ controlBusy: false }); }
  }
  return { status, busy, error, act, ...recorderPresentation(status) };
}

function useCaptureCopy(state: ReturnType<typeof recorderPresentation>['state']) {
  const t = useT();
  return {
    loading: [t('Getting ready…', 'جارٍ التجهيز…'), t('Checking your recorder.', 'جارٍ التحقق من المسجل.')],
    off: [t('Ready when you are.', 'جاهز حين تكون مستعدًا.'), t('Capture conversations. Come back to summaries and next steps.', 'سجّل محادثاتك وارجع إلى ملخصاتها وخطواتك التالية.')],
    permission: [t('Microphone access needed', 'يلزم السماح بالميكروفون'), t('Tap below to allow recording on this phone.', 'اضغط أدناه للسماح بالتسجيل على هذا الهاتف.')],
    resume: [t('Ready to resume.', 'جاهز للاستئناف.'), t('One tap brings your recorder back. Quiet hours still apply.', 'لمسة واحدة تعيد تشغيل المسجل مع احترام ساعات الهدوء.')],
    schedule: [t('Waiting for your schedule', 'بانتظار جدولك'), t('Recording starts after your quiet hours sync.', 'يبدأ التسجيل بعد مزامنة ساعات الهدوء.')],
    quiet: [t('A little quiet time.', 'وقت للهدوء.'), t('Both microphones are paused for your quiet hours.', 'الميكروفونان متوقفان خلال ساعات الهدوء.')],
    paused: [t('Taking a pause.', 'متوقف مؤقتًا.'), t('Your recordings are kept. Resume whenever you’re ready.', 'تسجيلاتك محفوظة. استأنف حين تكون مستعدًا.')],
    busy: [t('Microphone is busy', 'الميكروفون مشغول'), t('Listening continues when your call or other app releases it.', 'يستمر الاستماع حين تنتهي المكالمة أو يترك التطبيق الآخر الميكروفون.')],
    starting: [t('Getting your mic ready…', 'جارٍ تجهيز الميكروفون…'), t('Recording will begin when the microphone is ready.', 'سيبدأ التسجيل حين يصبح الميكروفون جاهزًا.')],
    listening: [t('Listening, with you.', 'يستمع إليك.'), t('Conversations become summaries and suggested next steps.', 'تتحول المحادثات إلى ملخصات وخطوات تالية مقترحة.')],
  }[state];
}

/** The same honest status and native controls on Home, Record and Ask. */
export function RecorderControl({ onOpen, onWatch, compact = false }: {
  onOpen?: () => void; onWatch?: () => void; compact?: boolean;
}) {
  const { status, busy, error, act, state, action } = useCaptureControl();
  const [title, description] = useCaptureCopy(state);
  const t = useT(), c = useColors();
  const ar = useApp(s => s.language).startsWith('ar');
  const row = ar ? 'row-reverse' : 'row';
  const label = action === 'pause' ? t('Pause 15 min', 'إيقاف 15 دقيقة')
    : action === 'resume' || state === 'resume' ? t('Resume recording', 'استئناف التسجيل')
    : state === 'permission' ? t('Allow microphone', 'السماح بالميكروفون') : t('Start recording', 'بدء التسجيل');
  const ActionIcon = action === 'pause' ? Pause : action === 'resume' || state === 'resume' ? Play : Mic;
  const active = state === 'listening';
  if (compact) return (
    <View style={{ marginHorizontal: 20, marginBottom: 8 }}>
      <View style={{ flexDirection: row, alignItems: 'center', flexWrap: 'wrap', gap: 8, backgroundColor: c.soft, borderRadius: 18, padding: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Open recording controls', 'فتح أدوات التسجيل')} onPress={onOpen}
          style={{ flex: 1, minWidth: 130, minHeight: 44, flexDirection: row, alignItems: 'center', gap: 10 }}>
          {state === 'quiet' ? <Moon size={19} color={c.primary} /> : <Mic size={19} color={active ? c.primary : c.muted} />}
          <Text style={{ flex: 1, color: c.text, fontSize: 13, lineHeight: 20, fontWeight: '600', textAlign: ar ? 'right' : 'left' }}>{title}</Text>
        </Pressable>
        {action && <Pressable accessibilityRole="button" disabled={busy} accessibilityState={{ disabled: busy }} onPress={() => act(action)}
          style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, backgroundColor: c.surface, borderRadius: 12 }}>
          {busy ? <ActivityIndicator color={c.primary} /> : <Text style={{ color: c.primary, fontWeight: '700', fontSize: 13 }}>{label}</Text>}
        </Pressable>}
      </View>
      <ErrorBox error={error} />
    </View>
  );
  return (
    <View style={{ marginBottom: 20 }}>
      <View style={{ borderRadius: 28, backgroundColor: '#123E3B', padding: 22, overflow: 'hidden' }}>
        <View style={{ flexDirection: row, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 18 }}>
          <Text style={{ color: '#ACD8CC', fontSize: 11, letterSpacing: 1.7, fontWeight: '700' }}>{t('YOUR DAILY CAPTURE', 'تسجيل يومك')}</Text>
          {(active || state === 'quiet') && <View style={{ flexDirection: row, alignItems: 'center', gap: 6 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: active ? '#A7F2C6' : '#93AAA6' }} />
            <Text style={{ color: '#E3F2ED', fontSize: 12 }}>{active ? t('Live', 'مباشر') : t('Quiet hours', 'ساعات الهدوء')}</Text>
          </View>}
        </View>
        <Text accessibilityRole="header" style={{ color: '#FFFFFF', fontSize: 29, lineHeight: 37, fontWeight: '700', letterSpacing: -0.7, textAlign: ar ? 'right' : 'left' }}>{title}</Text>
        <Text style={{ color: '#C7E0D8', fontSize: 14, lineHeight: 22, marginTop: 8, textAlign: ar ? 'right' : 'left' }}>{description}</Text>
        {state === 'quiet' && status?.quietHours && <Text style={{ color: '#C7E0D8', fontSize: 13, marginTop: 6, textAlign: ar ? 'right' : 'left' }}>{status.quietHours.start}–{status.quietHours.end} · {status.quietHours.timezone}</Text>}
        {state === 'paused' && <Text style={{ color: '#C7E0D8', marginTop: 6, textAlign: ar ? 'right' : 'left' }}>{t('Until ', 'حتى ')}{new Date(status!.config.pausedUntil).toLocaleTimeString(ar ? 'ar' : 'en', { hour: 'numeric', minute: '2-digit' })}</Text>}
        <View style={{ flexDirection: row, flexWrap: 'wrap', gap: 10, marginTop: 20 }}>
          {action && <Pressable accessibilityRole="button" disabled={busy} accessibilityState={{ disabled: busy }} onPress={() => act(action)}
            style={({ pressed }) => ({ flex: 1, minWidth: 160, minHeight: 54, borderRadius: 17, padding: 14, backgroundColor: '#D8F5E7', flexDirection: row, alignItems: 'center', justifyContent: 'center', gap: 9, opacity: busy || pressed ? 0.65 : 1 })}>
            {busy ? <ActivityIndicator color="#123E3B" /> : <ActionIcon size={20} color="#123E3B" />}
            <Text style={{ color: '#123E3B', fontSize: 15, fontWeight: '700', flexShrink: 1 }}>{label}</Text>
          </Pressable>}
          {status?.config.enabled && <Pressable accessibilityRole="button" accessibilityLabel={t('Stop recording', 'إيقاف التسجيل')} disabled={busy} accessibilityState={{ disabled: busy }} onPress={() => act('stop')}
            style={({ pressed }) => ({ minHeight: 54, borderRadius: 17, borderWidth: 1, borderColor: '#648B80', padding: 14, flexDirection: row, alignItems: 'center', justifyContent: 'center', gap: 8, opacity: pressed || busy ? 0.65 : 1 })}>
            <Square size={17} color="#FFFFFF" /><Text style={{ color: '#FFFFFF', fontWeight: '600' }}>{t('Stop', 'إيقاف')}</Text>
          </Pressable>}
        </View>
        <View style={{ flexDirection: row, flexWrap: 'wrap', gap: 10, marginTop: 16, alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: '#ACD8CC', fontSize: 12 }}>{duration(status?.queue.todaySpeechMs ?? 0)} {t('of speech today', 'من الكلام اليوم')}</Text>
          {onWatch && <Pressable accessibilityRole="button" onPress={onWatch} style={{ flexDirection: row, minHeight: 44, alignItems: 'center', gap: 6 }}>
            <Watch size={15} color="#ACD8CC" /><Text style={{ color: '#D8F5E7', fontSize: 12, fontWeight: '600' }}>{t('Your watch', 'ساعتك')}</Text><ArrowUpRight size={14} color="#ACD8CC" />
          </Pressable>}
        </View>
      </View>
      <ErrorBox error={error} />
      {status?.lastError && <ErrorBox error={status.lastError} />}
    </View>
  );
}
