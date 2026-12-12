import React, { useState, useEffect } from 'react';
import { View, Switch, Pressable } from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { activeModules as modules } from '../shared/core/product';
import { Native } from './native';
import { read, request } from './services';
import { startCompanion } from './companion';
import {
  Page,
  Heading,
  Title,
  Body,
  Card,
  Button,
  Input,
  Select,
  Sheet,
  DateField,
  ErrorBox,
  Empty,
  styles,
  useT,
  useColors,
} from './ui';
export function ReportsScreen({ route, navigation }: any) {
  const t = useT(),
    c = useColors(),
    cache = useQueryClient(),
    query = useQuery({
      queryKey: ['reports'],
      queryFn: () => read('/reports'),
    }),
    templates = useQuery({
      queryKey: ['report-templates'],
      queryFn: () => read('/report-templates'),
    }),
    [create, setCreate] = useState(false),
    [selected, setSelected] = useState<any>(null),
    [name, setName] = useState('My review'),
    [period, setPeriod] = useState('weekly'),
    [selectedModules, setModules] = useState<string[]>([...modules]),
    [from, setFrom] = useState<string | null>(null),
    [to, setTo] = useState<string | null>(null),
    [recurring, setRecurring] = useState(false),
    [frequency, setFrequency] = useState('weekly'),
    [error, setError] = useState('');
  useEffect(() => {
    if (route.params?.id)
      read(`/reports/${route.params.id}`)
        .then(setSelected)
        .catch(e => setError(e.message));
  }, [route.params?.id]);
  const mutation = useMutation({
    mutationFn: async () => {
      const spec = {
        name,
        period,
        modules: selectedModules,
        ...(period === 'custom' ? { from, to } : {}),
      };
      if (recurring)
        await request('/report-templates', {
          spec,
          schedule: {
            frequency,
            time: '08:00',
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            weekday: 1,
            day: 1,
          },
        });
      return request('/reports', spec);
    },
    onSuccess: r => {
      setCreate(false);
      setSelected(r);
      cache.invalidateQueries();
    },
  });
  const manage = useMutation({
    mutationFn: (r: any) =>
      request(
        `/report-templates/${r.id}`,
        {
          version: r.version,
          spec: r.spec,
          schedule: r.schedule,
          enabled: !r.enabled,
        },
        'PUT',
      ),
    onSuccess: () => cache.invalidateQueries(),
  });
  return (
    <Page>
      <Heading
        title={t('Your progress, in view.', 'تقدّمك أمام عينيك.')}
        subtitle={t(
          'Reports from your actual records, available without AI.',
          'تقارير من سجلاتك الفعلية، متاحة بدون ذكاء اصطناعي.',
        )}
      />
      <Button
        title={t('Review my week', 'راجع أسبوعي')}
        onPress={async () => {
          try {
            setSelected(
              await request('/reports', {
                name: t('My week', 'أسبوعي'),
                period: 'weekly',
                modules: [...modules],
                aiEnhanced: false,
              }),
            );
            cache.invalidateQueries();
          } catch (e: any) {
            setError(e.message);
          }
        }}
      />
      <Button
        secondary
        title={t('Ask for a report or schedule', 'اطلب تقريراً أو جدولاً')}
        onPress={async () => {
          try {
            await startCompanion(
              'Help me review my progress from my saved records. Ask only if you need to know the period or focus; gather the actual figures and explain what matters.',
            );
            navigation.navigate('Main', { screen: 'Companion' });
          } catch (e: any) {
            setError(e.message);
          }
        }}
      />
      <Button
        secondary
        title={t('Custom report options', 'خيارات تقرير مخصص')}
        onPress={() => setCreate(true)}
      />
      <ErrorBox error={error || query.error || manage.error} />
      {query.data?.items.length ? (
        query.data.items.map((r: any) => (
          <Pressable key={r.id} onPress={() => setSelected(r)}>
            <Card>
              <Title>{r.spec.name}</Title>
              <Body muted>{new Date(r.created_at).toLocaleDateString()}</Body>
              <Body style={{ marginTop: 10 }}>
                {r.result.summary.records} {t('records', 'سجل')} ·{' '}
                {r.result.summary.completed} {t('completed', 'مكتمل')}
              </Body>
            </Card>
          </Pressable>
        ))
      ) : (
        <Empty
          title={t('Make space to reflect', 'مساحة للتأمل')}
          message={t(
            'Choose a period and review what you have recorded.',
            'اختر فترة وراجع ما سجلته.',
          )}
        />
      )}
      <Title>{t('Recurring reports', 'التقارير الدورية')}</Title>
      {templates.data?.items.map((r: any) => (
        <Card key={r.id}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <Body style={{ flex: 1 }}>{r.spec.name}</Body>
            <Switch value={r.enabled} onValueChange={() => manage.mutate(r)} />
          </View>
          <Body muted>
            {r.next_at ? new Date(r.next_at).toLocaleString() : ''}
          </Body>
        </Card>
      ))}
      {create && (
        <Sheet
          visible
          title={t('Create report', 'إنشاء تقرير')}
          onClose={() => setCreate(false)}
        >
          <ErrorBox error={mutation.error} />
          <Input
            label={t('Name', 'الاسم')}
            value={name}
            onChangeText={setName}
          />
          <Select
            label={t('Period', 'الفترة')}
            value={period}
            onChange={setPeriod}
            options={[
              'daily',
              'weekly',
              'monthly',
              'quarterly',
              'annual',
              'custom',
            ].map(v => ({ value: v, label: v }))}
          />
          {period === 'custom' && (
            <>
              <DateField
                label={t('From', 'من')}
                value={from}
                onChange={setFrom}
              />
              <DateField label={t('To', 'إلى')} value={to} onChange={setTo} />
            </>
          )}
          {modules.map(m => (
            <View
              style={[
                styles.row,
                { justifyContent: 'space-between', marginBottom: 12 },
              ]}
              key={m}
            >
              <Body>{m}</Body>
              <Switch
                value={selectedModules.includes(m)}
                onValueChange={v =>
                  setModules(
                    v
                      ? [...selectedModules, m]
                      : selectedModules.filter(x => x !== m),
                  )
                }
              />
            </View>
          ))}
          <View
            style={[
              styles.row,
              { justifyContent: 'space-between', marginVertical: 18 },
            ]}
          >
            <Body style={{ flex: 1 }}>
              {t('Save recurring schedule', 'حفظ جدول متكرر')}
            </Body>
            <Switch value={recurring} onValueChange={setRecurring} />
          </View>
          {recurring && (
            <Select
              label={t(
                'Frequency (08:00 local)',
                'التكرار (٨ صباحاً بالتوقيت المحلي)',
              )}
              value={frequency}
              onChange={setFrequency}
              options={['daily', 'weekly', 'monthly'].map(v => ({
                value: v,
                label: v,
              }))}
            />
          )}
          <Button
            title={t('Generate report', 'إنشاء التقرير')}
            busy={mutation.isPending}
            onPress={() => mutation.mutate()}
          />
        </Sheet>
      )}
      {selected && (
        <Sheet
          visible
          title={selected.spec.name}
          onClose={() => setSelected(null)}
        >
          <Card>
            <Body muted>
              {new Date(selected.result.range.from).toLocaleDateString()} –{' '}
              {new Date(selected.result.range.to).toLocaleDateString()}
            </Body>
            <View
              style={[
                styles.row,
                { marginTop: 20, justifyContent: 'space-between' },
              ]}
            >
              {[
                ['records', t('Records', 'السجلات')],
                ['completed', t('Completed', 'المكتمل')],
                ['conversations', t('Conversations', 'المحادثات')],
              ].map(([key, text]) => (
                <View key={key} style={{ flex: 1 }}>
                  <Body style={{ fontSize: 27, fontWeight: '700' }}>
                    {selected.result.summary[key]}
                  </Body>
                  <Body muted style={{ fontSize: 12 }}>
                    {text}
                  </Body>
                </View>
              ))}
            </View>
          </Card>
          {selected.result.groups.map((g: any) => (
            <Card key={g.label}>
              <View style={[styles.row, { justifyContent: 'space-between' }]}>
                <Body>{g.label}</Body>
                <Body>{g.records}</Body>
              </View>
              <View
                style={{
                  height: 8,
                  backgroundColor: c.soft,
                  borderRadius: 4,
                  marginTop: 14,
                }}
              >
                <View
                  style={{
                    width: `${Math.min(
                      100,
                      (g.records /
                        Math.max(1, selected.result.summary.records)) *
                        100,
                    )}%`,
                    height: 8,
                    backgroundColor: c.primary,
                    borderRadius: 4,
                  }}
                />
              </View>
            </Card>
          ))}
          <Body muted style={{ fontSize: 13, marginVertical: 14 }}>
            {selected.result.basis}
          </Body>
          {['pdf', 'xlsx', 'csv', 'json'].map(format => (
            <Button
              key={format}
              title={`${t('Export', 'تصدير')} ${format.toUpperCase()}`}
              secondary
              onPress={() =>
                Native.exportReport(selected.id, format).catch(e =>
                  setError(e.message),
                )
              }
            />
          ))}
          <ErrorBox error={error} />
          {selected.result.records.map((r: any) => (
            <Card key={r.id}>
              <Title>{r.title ?? r.id}</Title>
              {Object.entries(r)
                .filter(([k]) => !['id', 'title'].includes(k))
                .map(([k, v]) => (
                  <Body key={k} muted>
                    {k}: {String(v ?? '—')}
                  </Body>
                ))}
            </Card>
          ))}
        </Sheet>
      )}
    </Page>
  );
}
