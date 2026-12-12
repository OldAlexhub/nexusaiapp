import React,{useEffect,useState} from 'react';
import { View, Text, Pressable } from 'react-native';
import { Mic, Pause, Play, Square, ChevronUp } from 'lucide-react-native';
import { Native } from './native';
import {
  useRecorder,
  startRecorder,
  refreshRecorder,
  duration,
} from './recorder';
import { useColors, useT } from './ui';
export function RecordingDock({ onOpen }: { onOpen: () => void }) {
  const c = useColors(),
    t = useT(),
    status = useRecorder(s => s.status),
    active = status?.recording === true;
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const label = status?.playbackActive?t('Audio playback · mic paused','تشغيل الصوت · التسجيل متوقف مؤقتاً'):active
    ? t('Listening', 'جارٍ الاستماع')
    : status?.lastError?t('Recording needs attention','التسجيل يحتاج إلى مراجعة'):status?.quietHours?.active?t('Quiet hours','ساعات الهدوء'):(status?.pausedUntil??0)>now?t('Paused','متوقف مؤقتا'):status?.running?t('Waiting for microphone','بانتظار الميكروفون'):t('Ready to listen', 'جاهز للاستماع');
  const action = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await refreshRecorder();
    } catch {
      onOpen();
    }
  };
  return (
    <View
      style={{
        backgroundColor: c.surface,
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderTopWidth: 1,
        borderTopColor: c.border,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Open recording controls', 'فتح أدوات التسجيل')}
        onPress={onOpen}
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          minHeight: 44,
        }}
      >
        <View
          style={{ backgroundColor: c.soft, padding: 10, borderRadius: 13 }}
        >
          <Mic size={19} color={active ? '#22A876' : c.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontWeight: '600', fontSize: 13 }}>
            {label}
            {active&&status?.sessionStartedAt?' · '+duration(now-status.sessionStartedAt):''}
          </Text>
          <Text style={{ color: c.muted, fontSize: 11, marginTop: 3 }}>
            {t('Phone', 'الهاتف')} ·{' '}
            {status?.watch?.receivedAt&&now-status.watch.receivedAt<120000
              ? t('Watch connected', 'الساعة متصلة')
              : t('Watch offline', 'الساعة غير متصلة')}
          </Text>
        </View>
        <ChevronUp size={16} color={c.muted} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          active
            ? t('Pause recording', 'إيقاف مؤقت')
            : t('Start recording', 'بدء التسجيل')
        }
        onPress={() =>
          action(active ? () => Native.recorderPause(60) : (status?.pausedUntil??0)>now?()=>Native.recorderResume():startRecorder)
        }
        style={{
          minWidth: 44,
          minHeight: 44,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 22,
          backgroundColor: c.primary,
        }}
      >
        {active ? (
          <Pause size={19} color="#fff" />
        ) : (
          <Play size={19} color="#fff" />
        )}
      </Pressable>
      {status?.running && (
        <Pressable
          accessibilityLabel={t('Stop recording', 'إيقاف التسجيل')}
          onPress={() => action(() => Native.recorderStop())}
          style={{ padding: 12 }}
        >
          <Square size={18} color={c.danger} />
        </Pressable>
      )}
    </View>
  );
}
