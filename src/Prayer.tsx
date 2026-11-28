import React, { useState } from 'react';
import { View, Text, PermissionsAndroid, Platform, Switch } from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { MapPin, Moon, Sun, LocateFixed } from 'lucide-react-native';
import {
  methods,
  prayerNames,
  prayerSettingsSchema,
} from '../shared/core/index';
import {
  prayerDay,
  geographicTimezone,
} from '../shared/core/prayer';
import { Native, saveCache } from './native';
import { read, request } from './services';
import {
  Page,
  Heading,
  Card,
  Body,
  Title,
  Button,
  Input,
  DateField,
  Select,
  Sheet,
  ErrorBox,
  Empty,
  Tag,
  styles,
  useColors,
  useT,
} from './ui';
export function PrayerSettings({
  settings,
  onClose,
}: {
  settings: any;
  onClose: () => void;
}) {
  const cache = useQueryClient(),
    t = useT(),
    [form, setForm] = useState<any>(
      settings.prayer ?? {
        latitude: '',
        longitude: '',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        method: '',
        madhab: 'shafi',
        highLatitude: 'middle',
        locationMode: 'manual',
        locationLabel: '',
        overrides: [],
      },
    ),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setForm({ ...form, [k]: v });
  const mutation = useMutation({
    mutationFn: async () => {
      const prayer = prayerSettingsSchema.parse({
        ...form,
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
      });
      const saved = await request(
        '/settings/prayer',
        { version: settings.version, prayer },
        'PUT',
      );
      await saveCache('/settings', saved);
      return saved;
    },
    onSuccess: () => {
      cache.invalidateQueries();
      onClose();
    },
  });
  async function locate() {
    setBusy(true);
    setError('');
    try {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED)
        throw new Error(
          t(
            'Location permission was declined. Enter your location manually.',
            'لم يتم السماح بالموقع. يمكنك إدخاله يدوياً.',
          ),
        );
      const p = JSON.parse(await Native.getLocation());
      setForm({
        ...form,
        latitude: p.latitude,
        longitude: p.longitude,
        timezone: geographicTimezone(p.latitude, p.longitude),
        locationMode: 'device',
        locationUpdatedAt: new Date(p.timestamp).toISOString(),
        locationLabel: t('Current location', 'الموقع الحالي'),
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      visible
      title={t('Prayer preferences', 'إعدادات الصلاة')}
      onClose={onClose}
    >
      <Body muted style={{ marginBottom: 20 }}>
        {t(
          'Your location determines the timetable. Your preferred convention and Asr method stay yours when you travel.',
          'موقعك يحدد المواقيت. وتظل طريقة الحساب والمذهب الذي اخترته كما هي أثناء السفر.',
        )}
      </Body>
      <ErrorBox error={error || mutation.error} />
      <Button
        title={t('Use my current location', 'استخدم موقعي الحالي')}
        busy={busy}
        secondary
        onPress={locate}
      />
      <Input
        label={t('Latitude', 'خط العرض')}
        value={String(form.latitude)}
        keyboardType="numeric"
        onChangeText={v => set('latitude', v)}
      />
      <Input
        label={t('Longitude', 'خط الطول')}
        value={String(form.longitude)}
        keyboardType="numeric"
        onChangeText={v => set('longitude', v)}
      />
      <Input
        label={t('Location name', 'اسم المكان')}
        value={form.locationLabel}
        onChangeText={v => set('locationLabel', v)}
      />
      <Input
        label={t('Timezone', 'المنطقة الزمنية')}
        value={form.timezone}
        onChangeText={v => set('timezone', v)}
        hint={t(
          'Check this near timezone borders.',
          'راجع المنطقة الزمنية بالقرب من الحدود.',
        )}
      />
      <Select
        label={t('Calculation convention', 'طريقة الحساب')}
        value={form.method}
        onChange={v => set('method', v)}
        options={[
          {
            value: '',
            label: t('Choose your convention', 'اختر طريقة الحساب'),
          },
          ...methods.map(m => ({
            value: m,
            label: m.replace(/([a-z])([A-Z])/g, '$1 $2'),
          })),
        ]}
      />
      <Select
        label={t('Asr method', 'حساب العصر')}
        value={form.madhab}
        onChange={v => set('madhab', v)}
        options={[
          {
            value: 'shafi',
            label: t(
              'Standard (Shafi, Maliki, Hanbali)',
              'الشافعي والمالكي والحنبلي',
            ),
          },
          { value: 'hanafi', label: t('Hanafi', 'الحنفي') },
        ]}
      />
      <Select
        label={t('High-latitude adjustment', 'معالجة خطوط العرض العليا')}
        value={form.highLatitude}
        onChange={v => set('highLatitude', v)}
        options={[
          { value: 'middle', label: t('Middle of the night', 'منتصف الليل') },
          { value: 'seventh', label: t('Seventh of the night', 'سُبع الليل') },
          { value: 'angle', label: t('Twilight angle', 'زاوية الشفق') },
        ]}
      />
      <Select
        label={t('Location mode', 'وضع الموقع')}
        value={form.locationMode}
        onChange={v => set('locationMode', v)}
        options={[
          { value: 'manual', label: t('Manual location', 'الموقع اليدوي') },
          {
            value: 'device',
            label: t('Follow my phone location', 'اتبع موقع هاتفي'),
          },
        ]}
      />
      <Title>{t('Adjustments in minutes', 'التعديلات بالدقائق')}</Title>
      {prayerNames.map(p => (
        <Input
          key={p}
          label={p}
          value={String(form.adjustments?.[p] ?? 0)}
          keyboardType="numeric"
          onChangeText={v =>
            set('adjustments', { ...form.adjustments, [p]: Number(v) })
          }
        />
      ))}
      <Body muted style={{ marginBottom: 15 }}>
        {t(
          'Mosque adhan and iqamah overrides can be managed in your Nexus dashboard and are included here after sync.',
          'يمكن إدارة مواقيت المسجد والإقامة في لوحة Nexus وستظهر هنا بعد المزامنة.',
        )}
      </Body>
      <Button
        title={t('Save prayer preferences', 'حفظ إعدادات الصلاة')}
        busy={mutation.isPending}
        onPress={() => mutation.mutate()}
      />
    </Sheet>
  );
}
export function PrayerScreen({ navigation }: any) {
  const t = useT(),
    c = useColors(),
    settings = useQuery({
      queryKey: ['settings'],
      queryFn: () => read('/settings'),
    }),
    [setup, setSetup] = useState(false),
    [selectedDate, setSelectedDate] = useState(DateTime.now().toISODate()!),
    [monthly, setMonthly] = useState(false);
  const query = useQuery({
    queryKey: ['local-prayer', settings.data?.prayer, selectedDate, monthly],
    queryFn: async () =>
      Array.from({ length: monthly ? 31 : 1 }, (_, i) =>
        prayerDay(
          settings.data.prayer,
          DateTime.fromISO(selectedDate).plus({ days: i }).toISODate()!,
        ),
      ),
    enabled: !!settings.data?.prayer,
  });
  const names = {
    fajr: t('Fajr', 'الفجر'),
    sunrise: t('Sunrise', 'الشروق'),
    dhuhr: t('Dhuhr', 'الظهر'),
    asr: t('Asr', 'العصر'),
    maghrib: t('Maghrib', 'المغرب'),
    isha: t('Isha', 'العشاء'),
  };
  return (
    <Page>
      <Heading
        eyebrow={t('A quiet moment', 'لحظة هادئة')}
        title={t('Prayer, wherever you are.', 'صلاتك، أينما كنت.')}
        subtitle={t(
          'Calculated locally. Available offline.',
          'حساب محلي. متاح بدون إنترنت.',
        )}
      />
      <ErrorBox error={settings.error || query.error} />
      {settings.data?.prayer ? (
        <>
          <Card>
            <View style={[styles.row, { marginBottom: 9 }]}>
              <MapPin size={21} color={c.primary} />
              <Title>
                {settings.data.prayer.locationLabel ||
                  t('Your location', 'موقعك')}
              </Title>
            </View>
            <Body muted>
              {settings.data.prayer.timezone}
              {'\n'}
              {settings.data.prayer.method} · {settings.data.prayer.madhab}
            </Body>
            <Button
              title={t('Location & calculation', 'الموقع وطريقة الحساب')}
              secondary
              onPress={() => setSetup(true)}
            />
          </Card>
          <Input
            label={t('Date', 'التاريخ')}
            value={selectedDate}
            onChangeText={setSelectedDate}
            placeholder="YYYY-MM-DD"
          />
          <Button
            title={
              monthly
                ? t('Show one day', 'عرض يوم واحد')
                : t('Show next 31 days', 'عرض ٣١ يوماً')
            }
            secondary
            onPress={() => setMonthly(!monthly)}
          />
          {query.data?.map(day => (
            <View key={day.date}>
              {monthly && <Title>{day.date}</Title>}
              {day.prayers.map(p => (
                <Card key={p.name} style={{ padding: 19 }}>
                  <View
                    style={[styles.row, { justifyContent: 'space-between' }]}
                  >
                    <View style={styles.row}>
                      {['fajr', 'isha'].includes(p.name) ? (
                        <Moon size={20} color={c.primary} />
                      ) : (
                        <Sun size={20} color={c.primary} />
                      )}
                      <Body style={{ fontWeight: '600' }}>{names[p.name]}</Body>
                    </View>
                    <Text
                      style={{ fontSize: 25, fontWeight: '600', color: c.text }}
                    >
                      {p.local ?? '—'}
                    </Text>
                  </View>
                  <Body muted style={{ fontSize: 12, marginTop: 7 }}>
                    {p.source === 'mosque_override'
                      ? t('Mosque adhan override', 'موعد الأذان حسب المسجد')
                      : t('Calculated prayer time', 'وقت الصلاة المحسوب')}
                    {p.iqamah
                      ? ` · ${t('Iqamah', 'الإقامة')} ${DateTime.fromISO(p.iqamah).setZone(day.timezone).toFormat('HH:mm')}`
                      : ''}
                  </Body>
                </Card>
              ))}
            </View>
          ))}
        </>
      ) : (
        <Empty
          title={t('Set your prayer location', 'حدد موقع الصلاة')}
          message={t(
            'Choose your geography and calculation preferences. Manual location works without permission.',
            'اختر موقعك وطريقة الحساب. يعمل الموقع اليدوي بدون إذن.',
          )}
        />
      )}
      {!settings.data?.prayer && (
        <Button
          title={t('Choose location & method', 'اختر الموقع والطريقة')}
          disabled={!settings.data}
          onPress={() => setSetup(true)}
        />
      )}
      <Button
        title={t(
          'Worship goals & sourced collection',
          'أهداف العبادة والمحتوى الموثق',
        )}
        secondary
        onPress={() => navigation.navigate('Module', { module: 'worship' })}
      />
      {setup && settings.data && (
        <PrayerSettings
          settings={settings.data}
          onClose={() => setSetup(false)}
        />
      )}
    </Page>
  );
}
