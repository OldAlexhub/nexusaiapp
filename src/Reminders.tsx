import React, { useState } from 'react';
import { View, Alert, Switch } from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { Bell, Plus } from 'lucide-react-native';
import { modules, prayerNames, reminderSchema } from '../shared/core/index';
import { read, request, synchronize } from './services';
import {
  Page,
  Heading,
  Body,
  Title,
  Card,
  Button,
  Input,
  Select,
  DateField,
  Sheet,
  ErrorBox,
  Empty,
  Tag,
  styles,
  useColors,
  useT,
} from './ui';
export function ReminderEditor({
  reminder,
  onClose,
}: {
  reminder?: any;
  onClose: () => void;
}) {
  const t = useT(),
    c = useColors(),
    cache = useQueryClient(),
    [title, setTitle] = useState(reminder?.title ?? ''),
    [body, setBody] = useState(reminder?.body ?? ''),
    [type, setType] = useState(reminder?.schedule.type ?? 'once'),
    [at, setAt] = useState<string | null>(reminder?.schedule.at ?? null),
    [time, setTime] = useState(reminder?.schedule.time ?? '09:00'),
    [fromTime, setFromTime] = useState(reminder?.schedule.fromTime ?? '09:00'),
    [toTime, setToTime] = useState(reminder?.schedule.toTime ?? '20:00'),
    [every, setEvery] = useState(
      String(reminder?.schedule.everyMinutes ?? 120),
    ),
    [start, setStart] = useState(
      reminder?.schedule.start ?? DateTime.now().toISODate(),
    ),
    [end, setEnd] = useState(reminder?.schedule.end ?? ''),
    [prayer, setPrayer] = useState(reminder?.schedule.prayer ?? 'dhuhr'),
    [offset, setOffset] = useState(
      String(reminder?.schedule.offsetMinutes ?? 0),
    ),
    [record, setRecord] = useState(reminder?.schedule.recordId ?? ''),
    [module, setModule] = useState(reminder?.module ?? 'memory'),
    [priority, setPriority] = useState(reminder?.priority ?? 'gentle'),
    [days, setDays] = useState<number[]>(
      reminder?.schedule.days ?? [1, 2, 3, 4, 5, 6, 7],
    );
  const records = useQuery({
      queryKey: ['records', 'reminder-options'],
      queryFn: () => read('/records?limit=100'),
    }),
    settings = useQuery({
      queryKey: ['settings'],
      queryFn: () => read('/settings'),
    });
  const mutation = useMutation({
    mutationFn: async () => {
      const schedule =
        type === 'once'
          ? { type, at }
          : type === 'fixed'
          ? {
              type,
              time,
              start,
              end: end || undefined,
              days,
            }
          : type === 'prayer'
          ? {
              type,
              prayer,
              offsetMinutes: Number(offset),
              days,
              start,
              end: end || undefined,
            }
          : type === 'interval'
          ? {
              type,
              fromTime,
              toTime,
              everyMinutes: Number(every),
              start,
              end: end || undefined,
              days,
            }
          : { type, recordId: record, offsetMinutes: Number(offset) };
      const value = reminderSchema.parse({
        title,
        body,
        module,
        timezone:
          reminder?.timezone ??
          settings.data?.prayer?.timezone ??
          settings.data?.preferences?.timezone ??
          Intl.DateTimeFormat().resolvedOptions().timeZone,
        schedule,
        priority,
        enabled: reminder?.enabled ?? true,
        classification:
          reminder?.classification ??
          (module === 'worship' ? 'religious' : 'personal'),
        channels: reminder?.channels ?? ['android', 'dashboard'],
      });
      const r = reminder
        ? await request(
            `/reminders/${reminder.id}`,
            { version: reminder.version, reminder: value },
            'PUT',
          )
        : await request('/reminders', value);
      await synchronize();
      return r;
    },
    onSuccess: () => {
      cache.invalidateQueries();
      onClose();
    },
  });
  return (
    <Sheet
      visible
      title={t('A gentle reminder', 'تذكير لطيف')}
      onClose={onClose}
    >
      <ErrorBox error={mutation.error} />
      <Input
        label={t('What should you remember?', 'بماذا نذكّرك؟')}
        value={title}
        onChangeText={setTitle}
      />
      <Input
        label={t('Short reminder text', 'نص التذكير المختصر')}
        multiline
        value={body}
        onChangeText={setBody}
      />
      <Select
        label={t('Area of life', 'مجال الحياة')}
        value={module}
        onChange={setModule}
        options={modules.map(m => ({ value: m, label: m }))}
      />
      <Select
        label={t('Timing', 'التوقيت')}
        value={type}
        onChange={setType}
        options={[
          { value: 'once', label: t('One time', 'مرة واحدة') },
          {
            value: 'fixed',
            label: t('Recurring local time', 'وقت محلي متكرر'),
          },
          { value: 'prayer', label: t('Relative to prayer', 'مرتبط بالصلاة') },
          { value: 'event', label: t('Relative to an event', 'مرتبط بحدث') },
          { value: 'interval', label: t('Gentle intervals', 'فترات تذكير') },
        ]}
      />
      {type === 'once' ? (
        <DateField label={t('When', 'الموعد')} value={at} onChange={setAt} />
      ) : type === 'fixed' ? (
        <Input
          label={t('Local time (24 hour)', 'الوقت المحلي (٢٤ ساعة)')}
          value={time}
          onChangeText={setTime}
          placeholder="09:00"
        />
      ) : type === 'prayer' ? (
        <Select
          label={t('Prayer', 'الصلاة')}
          value={prayer}
          onChange={setPrayer}
          options={prayerNames.map(p => ({ value: p, label: p }))}
        />
      ) : type === 'interval' ? (
        <>
          <Input
            label={t('Every (minutes)', 'كل (دقائق)')}
            value={every}
            onChangeText={setEvery}
            keyboardType="numeric"
          />
          <Input
            label={t('From time', 'من الساعة')}
            value={fromTime}
            onChangeText={setFromTime}
          />
          <Input
            label={t('Until time', 'حتى الساعة')}
            value={toTime}
            onChangeText={setToTime}
          />
        </>
      ) : (
        <Select
          label={t('Event', 'الحدث')}
          value={record}
          onChange={setRecord}
          options={[
            { value: '', label: t('Choose an event', 'اختر حدثاً') },
            ...(records.data?.items ?? [])
              .filter((r: any) => r.event_at || r.due_at)
              .map((r: any) => ({ value: r.id, label: r.title })),
          ]}
        />
      )}
      {['prayer', 'event'].includes(type) && (
        <Input
          label={t(
            'Minutes before (−) or after (+)',
            'الدقائق قبل (−) أو بعد (+)',
          )}
          value={offset}
          onChangeText={setOffset}
          keyboardType="numeric"
        />
      )}
      {['fixed', 'prayer', 'interval'].includes(type) && (
        <>
          <Input
            label={t('Start date · YYYY-MM-DD', 'تاريخ البداية · YYYY-MM-DD')}
            value={start ?? ''}
            onChangeText={setStart}
          />
          <Input
            label={t('End date · optional', 'تاريخ النهاية · اختياري')}
            value={end}
            onChangeText={setEnd}
          />
        </>
      )}
      {['fixed', 'prayer', 'interval'].includes(type) && (
        <Card>
          <Title>{t('Repeat on', 'أيام التكرار')}</Title>
          {[
            'Monday',
            'Tuesday',
            'Wednesday',
            'Thursday',
            'Friday',
            'Saturday',
            'Sunday',
          ].map((d, i) => (
            <View
              key={d}
              style={[
                styles.row,
                { justifyContent: 'space-between', marginBottom: 8 },
              ]}
            >
              <Body>{d}</Body>
              <Switch
                accessibilityLabel={d}
                value={days.includes(i + 1)}
                onValueChange={v =>
                  setDays(v ? [...days, i + 1] : days.filter(x => x !== i + 1))
                }
              />
            </View>
          ))}
        </Card>
      )}
      <Select
        label={t('Priority', 'الأولوية')}
        value={priority}
        onChange={setPriority}
        options={[
          { value: 'gentle', label: t('Gentle', 'هادئ') },
          { value: 'normal', label: t('Normal', 'عادي') },
          {
            value: 'important',
            label: t(
              'Important · allowed in quiet hours',
              'مهم · مسموح أثناء ساعات الهدوء',
            ),
          },
        ]}
      />
      <Body muted style={{ marginBottom: 17 }}>
        {t(
          'Your daily limit and quiet hours apply. Which apps reach your watch is set in the Galaxy Wearable app.',
          'يُطبق الحد اليومي وساعات الهدوء. تحدد التطبيقات التي تصل إلى ساعتك من تطبيق Galaxy Wearable.',
        )}
      </Body>
      <Button
        title={t('Save reminder', 'حفظ التذكير')}
        busy={mutation.isPending}
        onPress={() => mutation.mutate()}
      />
    </Sheet>
  );
}
export function RemindersScreen() {
  const t = useT(),
    c = useColors(),
    cache = useQueryClient(),
    query = useQuery({
      queryKey: ['reminders'],
      queryFn: () => read('/reminders'),
    }),
    history = useQuery({
      queryKey: ['notifications'],
      queryFn: () => read('/notifications'),
    }),
    [editing, setEditing] = useState<any>(null),
    [create, setCreate] = useState(false),
    [showHistory, setShowHistory] = useState(false);
  const mutation = useMutation({
    mutationFn: ({ r, action }: { r: any; action: string }) =>
      action === 'delete'
        ? request(`/reminders/${r.id}`, { version: r.version }, 'DELETE')
        : request(
            `/reminders/${r.id}`,
            {
              version: r.version,
              reminder: {
                title: r.title,
                body: r.body,
                module: r.module,
                classification: r.classification,
                timezone: r.timezone,
                schedule: r.schedule,
                enabled: !r.enabled,
                priority: r.priority,
                channels: r.channels,
              },
            },
            'PUT',
          ),
    onSuccess: () => {
      cache.invalidateQueries();
      synchronize().catch(() => {});
    },
  });
  return (
    <Page>
      <Heading
        title={t('Reminders', 'التذكيرات')}
        subtitle={t('Less to keep in your head.', 'أقل مما يشغل بالك.')}
      />
      <Button
        title={t('New reminder', 'تذكير جديد')}
        onPress={() => setCreate(true)}
        icon={<Plus size={18} color="#fff" />}
      />
      <Button
        title={
          showHistory
            ? t('Show schedule', 'عرض الجدول')
            : t('Delivery history', 'سجل التنبيهات')
        }
        secondary
        onPress={() => setShowHistory(!showHistory)}
      />
      <ErrorBox error={query.error || mutation.error} />
      {showHistory ? (
        (history.data?.items ?? []).map((r: any) => (
          <Card key={r.id}>
            <Title>{r.title}</Title>
            <Body muted>{new Date(r.scheduled_at).toLocaleString()}</Body>
            <Tag text={r.status} />
            {r.reason && <Body muted>{r.reason}</Body>}
          </Card>
        ))
      ) : query.data?.items.length ? (
        query.data.items.map((r: any) => (
          <Card key={r.id}>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <Title>{r.title}</Title>
              <Switch
                accessibilityLabel={r.title}
                value={r.enabled}
                onValueChange={() => mutation.mutate({ r, action: 'toggle' })}
              />
            </View>
            <Body muted>
              {r.schedule.type === 'once'
                ? new Date(r.schedule.at).toLocaleString()
                : r.schedule.type === 'prayer'
                ? `${r.schedule.prayer} ${
                    r.schedule.offsetMinutes >= 0 ? '+' : ''
                  }${r.schedule.offsetMinutes} min`
                : r.schedule.type === 'fixed'
                ? r.schedule.time
                : t('Relative to an event', 'مرتبط بحدث')}
            </Body>
            <Button
              title={t('Edit', 'تعديل')}
              secondary
              onPress={() => setEditing(r)}
            />
            <Button
              title={t('Delete', 'حذف')}
              secondary
              onPress={() =>
                Alert.alert(t('Delete reminder?', 'حذف التذكير؟'), r.title, [
                  { text: t('Keep', 'احتفاظ'), style: 'cancel' },
                  {
                    text: t('Delete', 'حذف'),
                    style: 'destructive',
                    onPress: () => mutation.mutate({ r, action: 'delete' }),
                  },
                ])
              }
            />
          </Card>
        ))
      ) : (
        <Empty
          title={t('Room for a quieter day', 'مساحة ليوم أهدأ')}
          message={t(
            'Add only the reminders that help you.',
            'أضف التذكيرات التي تساعدك فقط.',
          )}
        />
      )}
      {(create || editing) && (
        <ReminderEditor
          reminder={editing ?? undefined}
          onClose={() => {
            setEditing(null);
            setCreate(false);
          }}
        />
      )}
    </Page>
  );
}
