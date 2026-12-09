import React, { useEffect, useState } from 'react';
import { PermissionsAndroid, Platform, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { Native } from './native';
import {
  type Autopilot,
  defaultAutopilot,
  loadAutopilot,
  saveAutopilot,
} from './autopilot';
import { Page, Heading, Card, Title, Body, Button, Select, Tag, ErrorBox, useT } from './ui';

type Status = {
  notifications: boolean;
  exactAlarms: boolean;
  calendar: boolean;
  battery: boolean;
  recorder: boolean;
  microphone: boolean;
  watchSeenAt: number | null;
  scheduled: number;
  next: { title: string; at: number } | null;
};

/** One-time setup, then nothing to touch: every alert reaches the phone and the watch on its own. */
export function AutopilotScreen() {
  const t = useT(),
    [config, setConfig] = useState<Autopilot>(defaultAutopilot),
    [error, setError] = useState<unknown>(null),
    [busy, setBusy] = useState(false),
    status = useQuery({
      queryKey: ['autopilot-status'],
      queryFn: async () => JSON.parse(await Native.autopilotStatus()) as Status,
      refetchInterval: 5000,
    });
  useEffect(() => {
    void loadAutopilot().then(setConfig);
  }, []);
  async function update(patch: Partial<Autopilot>) {
    const next = { ...config, ...patch };
    setConfig(next);
    try {
      await saveAutopilot(next);
      setError(null);
    } catch (e) {
      setError(e);
    }
    void status.refetch();
  }
  async function grant() {
    setBusy(true);
    try {
      if (Platform.OS === 'android') {
        const wanted = [
          PermissionsAndroid.PERMISSIONS.READ_CALENDAR,
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          ...(Number(Platform.Version) >= 33 ? [PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS] : []),
        ];
        await PermissionsAndroid.requestMultiple(wanted);
        const s = JSON.parse(await Native.autopilotStatus()) as Status;
        if (!s.exactAlarms) Native.exactAlarmSettings();
        else if (!s.battery) Native.batterySettings();
      }
      await saveAutopilot(config);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
      void status.refetch();
    }
  }
  const s = status.data;
  const onOff = [
    { value: 'on', label: t('On', 'تشغيل') },
    { value: 'off', label: t('Off', 'إيقاف') },
  ];
  const toggle = (label: string, key: keyof Autopilot) => (
    <Select
      label={label}
      value={config[key] ? 'on' : 'off'}
      options={onOff}
      onChange={v => update({ [key]: v === 'on' } as Partial<Autopilot>)}
    />
  );
  const check = (ok: boolean | null | undefined, yes: string, no: string) => (
    <Tag text={`${ok ? '✓' : ok === null ? '?' : '✗'} ${ok ? yes : no}`} />
  );
  const ready =
    !!s && s.notifications && s.exactAlarms && s.calendar && s.battery && s.microphone;
  const watchRecent = !!s?.watchSeenAt && Date.now() - s.watchSeenAt < 30 * 60000;
  return (
    <Page>
      <Heading
        title={t('Autopilot', 'الطيار الآلي')}
        subtitle={t(
          'Prayer, remembrance, Quran and your calendar reach your phone and Galaxy Watch on their own.',
          'الصلاة والأذكار والقرآن وتقويمك تصل إلى هاتفك وساعة Galaxy تلقائيًا.',
        )}
      />
      <ErrorBox error={error || status.error} />
      <Card>
        <Title>{ready ? t('Ready — nothing to touch', 'جاهز — لا حاجة للمس شيء') : t('One-time setup', 'إعداد لمرة واحدة')}</Title>
        <View style={{ marginVertical: 12, gap: 8 }}>
          {check(s?.notifications, t('Notifications allowed', 'الإشعارات مسموحة'), t('Notifications blocked', 'الإشعارات محظورة'))}
          {check(s?.exactAlarms, t('On-time alarms', 'تنبيهات في موعدها'), t('Alarms may be late', 'قد تتأخر التنبيهات'))}
          {check(s?.calendar, t('Calendar connected', 'التقويم متصل'), t('Calendar not connected', 'التقويم غير متصل'))}
          {check(s?.battery, t('Battery unrestricted', 'البطارية بلا قيود'), t('Battery saver may delay alerts', 'قد يؤخر توفير البطارية التنبيهات'))}
          {check(s?.microphone, t('Microphone allowed', 'الميكروفون مسموح'), t('Microphone not allowed', 'الميكروفون غير مسموح'))}
          {check(s?.recorder, t('Recorder running', 'المسجل يعمل'), t('Recorder not running', 'المسجل لا يعمل'))}
          {check(s ? watchRecent : undefined, t('Galaxy Watch connected', 'ساعة Galaxy متصلة'), t('Watch not heard from recently', 'لم تتصل الساعة مؤخرًا'))}
        </View>
        {s?.next && (
          <Body muted>
            {t('Next', 'التالي')}: {s.next.title} · {DateTime.fromMillis(s.next.at).toFormat('ccc HH:mm')} ·{' '}
            {t(`${s.scheduled} scheduled`, `${s.scheduled} مجدولة`)}
          </Body>
        )}
        {!ready && <Button title={t('Grant remaining access', 'منح الأذونات المتبقية')} busy={busy} onPress={grant} />}
        <Button title={t('Send a test to my watch', 'أرسل اختبارًا إلى ساعتي')} secondary onPress={() => Native.autopilotTest().catch(setError)} />
        <Body muted>
          {t(
            'In the Galaxy Wearable app, under Watch settings → Notifications, allow Nexus Life AI. If your calendar app also notifies the watch, turn it off there to avoid doubles.',
            'في تطبيق Galaxy Wearable، من إعدادات الساعة ← الإشعارات، اسمح لتطبيق Nexus Life AI. إذا كان تطبيق التقويم يرسل إشعارات إلى الساعة أيضًا، أوقفه هناك لتجنب التكرار.',
          )}
        </Body>
      </Card>
      <Card>
        <Title>{t('What reaches your phone and watch', 'ما يصل إلى هاتفك وساعتك')}</Title>
        {toggle(t('Autopilot', 'الطيار الآلي'), 'enabled')}
        {toggle(t('Prayer times', 'أوقات الصلاة'), 'prayer')}
        {toggle(t('Remembrance after each prayer', 'الأذكار بعد كل صلاة'), 'afterPrayer')}
        <Select
          label={t('Minutes after the prayer time', 'دقائق بعد وقت الصلاة')}
          value={String(config.afterPrayerMinutes)}
          options={[5, 10, 15, 20, 30].map(n => ({ value: String(n), label: String(n) }))}
          onChange={v => update({ afterPrayerMinutes: Number(v) })}
        />
        {toggle(t('Morning & evening remembrance', 'أذكار الصباح والمساء'), 'morningEvening')}
        {toggle(t('Daily Quran portion', 'الورد اليومي من القرآن'), 'quran')}
        <Select
          label={t('Verses each day', 'عدد الآيات يوميًا')}
          value={String(config.quranVerses)}
          options={[3, 5, 10, 15, 20].map(n => ({ value: String(n), label: String(n) }))}
          onChange={v => update({ quranVerses: Number(v) })}
        />
        {toggle(t('Friday preparation', 'الاستعداد للجمعة'), 'friday')}
        {toggle(t('Calendar alerts', 'تنبيهات التقويم'), 'calendar')}
        <Select
          label={t('Alert before each event', 'التنبيه قبل كل موعد')}
          value={String(config.calendarLeadMinutes)}
          options={[0, 5, 10, 15, 30].map(n => ({ value: String(n), label: n ? t(`${n} minutes`, `${n} دقائق`) : t('At start', 'عند البدء') }))}
          onChange={v => update({ calendarLeadMinutes: Number(v) })}
        />
        {toggle(t("Morning agenda", 'جدول الصباح'), 'agenda')}
        <Select
          label={t('Agenda time', 'وقت الجدول')}
          value={config.agendaTime}
          options={['06:30', '07:00', '07:30', '08:00', '09:00'].map(v => ({ value: v, label: v }))}
          onChange={v => update({ agendaTime: v })}
        />
        <Select
          label={t('Language of alerts', 'لغة التنبيهات')}
          value={config.language}
          options={[
            { value: 'both', label: t('Arabic and English', 'العربية والإنجليزية') },
            { value: 'ar', label: 'العربية' },
            { value: 'en', label: 'English' },
          ]}
          onChange={v => update({ language: v as Autopilot['language'] })}
        />
        <Body muted>
          {t(
            'Quran text: Tanzil; meaning: Pickthall. Remembrance: Sahih Muslim 591 and 597; Abu Dawud 5082. Nothing religious is AI-generated.',
            'نص القرآن: Tanzil؛ المعنى: Pickthall. الأذكار: صحيح مسلم 591 و597؛ أبو داود 5082. لا يُولَّد أي نص ديني بالذكاء الاصطناعي.',
          )}
        </Body>
      </Card>
    </Page>
  );
}
