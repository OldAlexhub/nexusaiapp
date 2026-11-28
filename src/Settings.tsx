import React, { useState, useEffect } from 'react';
import {
  View,
  Switch,
  PermissionsAndroid,
  Platform,
  Linking,
  Alert,
  I18nManager,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { modules, classifications } from '../shared/core/index';
import { Native, saveCache, cached } from './native';
import { read, request, synchronize, refreshPending } from './services';
import { useApp } from './state';
import { resumeAfterChatGptSignIn } from './companion';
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
  ErrorBox,
  Tag,
  styles,
  useT,
} from './ui';
export function SyncScreen() {
  const t = useT(),
    cache = useQueryClient(),
    pending = useQuery({ queryKey: ['pending'], queryFn: refreshPending }),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function sync() {
    setBusy(true);
    try {
      await synchronize();
      cache.invalidateQueries();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function retainAsNew(p: any) {
    try {
      const record = {
        ...p.operation.record,
        id: await Native.uuid(),
        title: p.operation.record.title + ' (recovered copy)',
      };
      await Native.resolvePending(
        p.id,
        JSON.stringify({
          operationId: await Native.uuid(),
          action: 'create',
          record,
        }),
      );
      await sync();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Page>
      <Heading
        title={t('Sync & recovery', 'المزامنة والاسترداد')}
        subtitle={t(
          'Pending changes stay on your phone until Nexus accepts them.',
          'تظل التغييرات على هاتفك حتى يقبلها Nexus.',
        )}
      />
      <ErrorBox error={error || pending.error} />
      <Button title={t('Sync now', 'مزامنة الآن')} onPress={sync} busy={busy} />
      {pending.data?.length ? (
        pending.data.map((p: any) => (
          <Card key={p.id}>
            <Title>{p.operation.record?.title ?? p.operation.recordId}</Title>
            <Tag text={p.status} />
            <Body style={{ marginTop: 12 }}>{p.operation.record?.content}</Body>
            {p.status !== 'pending' && (
              <>
                <Body muted style={{ marginTop: 12 }}>
                  {t(
                    'This change needs review. Save your version as a separate record to preserve both versions.',
                    'يحتاج هذا التغيير للمراجعة. احفظ نسختك كسجل منفصل للاحتفاظ بالنسختين.',
                  )}
                </Body>
                <Button
                  title={t('Keep both versions', 'احتفظ بالنسختين')}
                  secondary
                  onPress={() => retainAsNew(p)}
                />
              </>
            )}
          </Card>
        ))
      ) : (
        <Card>
          <Title>{t('Everything is in sync.', 'كل شيء متزامن.')}</Title>
          <Body muted>
            {t('No pending record changes.', 'لا توجد تغييرات معلقة.')}
          </Body>
        </Card>
      )}
    </Page>
  );
}
export function SettingsScreen({ navigation }: any) {
  const t = useT(),
    cache = useQueryClient(),
    state = useApp(),
    settings = useQuery({
      queryKey: ['settings'],
      queryFn: () => read('/settings'),
    }),
    status = useQuery({
      queryKey: ['native-status'],
      queryFn: async () => JSON.parse(await Native.status()),
    }),
    accounts = useQuery({
      queryKey: ['chatAccounts'],
      queryFn: async () => JSON.parse(await Native.chatAccounts()),
    }),
    [editing, setEditing] = useState(false),
    [form, setForm] = useState<any>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [accountNotice, setAccountNotice] = useState('');
  const [model, setModel] = useState('');
  const activeAccount = accounts.data?.accounts.find(
    (a: any) => a.active && a.authorized,
  );
  const models = useQuery({
    queryKey: ['chatModels', activeAccount?.clientId],
    queryFn: async () => JSON.parse(await Native.chatModels()),
    enabled: !!activeAccount,
  });
  useEffect(() => {
    cached<string>('companion-model').then(v => setModel(v ?? ''));
  }, []);
  const save = useMutation({
    mutationFn: () =>
      request(
        '/settings',
        { version: settings.data.version, preferences: form },
        'PUT',
      ),
    onSuccess: async result => {
      await saveCache('/settings', result);
      state.set({
        language: result.preferences.language,
        theme: result.preferences.theme,
      });
      const rtl = result.preferences.language.startsWith('ar');
      if (I18nManager.isRTL !== rtl) {
        I18nManager.allowRTL(rtl);
        I18nManager.forceRTL(rtl);
        Alert.alert(
          t('Language saved', 'تم حفظ اللغة'),
          t(
            'Restart the app to apply the full layout direction.',
            'أعد تشغيل التطبيق لتطبيق اتجاه العرض بالكامل.',
          ),
        );
      }
      cache.invalidateQueries();
      setEditing(false);
    },
  });
  async function authorize(id: string | null) {
    setBusy(true);
    setError('');
    try {
      const result = JSON.parse(await Native.chatAuthorize(id));
      const ready = result.accounts?.some((a: any) => a.active && a.authorized);
      if (ready) void resumeAfterChatGptSignIn().catch(() => {});
      cache.invalidateQueries({ queryKey: ['chatAccounts'] });
      cache.invalidateQueries({ queryKey: ['chatModels'] });
      setAccountNotice(
        ready
          ? t(
              'Connected. Your companion is ready to plan, research and learn with you.',
              'تم الاتصال. رفيقك جاهز للتخطيط والبحث والتعلم معك.',
            )
          : t(
              'Your identity is connected, but ChatGPT plan access was not granted. Continue with ChatGPT to enable it.',
              'تم ربط هويتك، لكن لم يُمنح إذن استخدام خطة ChatGPT. تابع تسجيل الدخول لمنح الإذن.',
            ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function permission() {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33)
      await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      );
    cache.invalidateQueries({ queryKey: ['native-status'] });
  }
  return (
    <Page>
      <Heading
        title={t('Designed around you.', 'مصمم حولك.')}
        subtitle={t(
          'Choose what Nexus knows and when it interrupts.',
          'اختر ما يعرفه Nexus ومتى ينبهك.',
        )}
      />
      <ErrorBox error={error || settings.error} />
      <Card>
        <Title>{state.session?.name}</Title>
        <Body muted>{state.session?.baseUrl}</Body>
        <Button
          title={t(
            'Language, appearance & quiet hours',
            'اللغة والمظهر وساعات الهدوء',
          )}
          secondary
          disabled={!settings.data}
          onPress={() => {
            setForm(settings.data.preferences);
            setEditing(true);
          }}
        />
      </Card>
      <Card>
        <Title>ChatGPT</Title>
        {activeAccount && (
          <Select
            label={t('Model preference', 'تفضيل النموذج')}
            value={model}
            options={[
              {
                value: '',
                label: t('Automatic · recommended', 'تلقائي · موصى به'),
              },
              ...(models.data?.models ?? [])
                .filter((m: any) => m.visibility === 'list')
                .map((m: any) => ({
                  value: m.slug,
                  label: m.display_name ?? m.slug,
                })),
            ]}
            onChange={v => {
              setModel(v);
              void saveCache('companion-model', v);
            }}
          />
        )}
        <Body muted>
          {t(
            'Sign in using your account in the system browser. Credentials and inference stay here on Android.',
            'سجل الدخول بحسابك في متصفح النظام. بيانات الدخول وطلبات الذكاء الاصطناعي تبقى هنا على أندرويد.',
          )}
        </Body>
        {accountNotice && (
          <Body style={{ marginVertical: 12 }}>{accountNotice}</Body>
        )}
        {accounts.data?.accounts.map((a: any) => (
          <View key={a.clientId} style={{ marginTop: 20 }}>
            <Body style={{ fontWeight: '600' }}>{a.email || a.subject}</Body>
            <Body muted style={{ fontSize: 12 }}>
              {a.clientId.slice(0, 18)}…
            </Body>
            <Tag
              text={
                a.authorized
                  ? a.active
                    ? t('Active', 'نشط')
                    : t('Authorized', 'مصرّح')
                  : t('Sign-in required', 'يلزم تسجيل الدخول')
              }
            />
            {!a.active && a.authorized && (
              <Button
                title={t('Use this account', 'استخدم هذا الحساب')}
                secondary
                onPress={() =>
                  Native.chatSelect(a.clientId).then(() =>
                    cache.invalidateQueries(),
                  )
                }
              />
            )}
            <Button
              title={t('Continue with ChatGPT', 'المتابعة مع ChatGPT')}
              busy={busy}
              secondary
              onPress={() => authorize(a.clientId)}
            />
            {a.authorized && (
              <Button
                title={t('Disconnect account', 'فصل الحساب')}
                secondary
                onPress={async () => {
                  try {
                    const r = JSON.parse(
                      await Native.chatDisconnect(a.clientId),
                    );
                    setAccountNotice(
                      r.remoteRevocationConfirmed
                        ? t(
                            'Session revoked and credentials removed.',
                            'أُلغيت الجلسة وحُذفت بيانات الدخول.',
                          )
                        : t(
                            'Local credentials removed. Remote revocation was not confirmed; disconnect Nexus in ChatGPT Settings.',
                            'حُذفت بيانات الدخول محلياً. لم يتأكد الإلغاء عن بُعد؛ افصل Nexus من إعدادات ChatGPT.',
                          ),
                    );
                    cache.invalidateQueries();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              />
            )}
          </View>
        ))}
        <Button
          title={t('Continue with ChatGPT', 'المتابعة مع ChatGPT')}
          busy={busy}
          onPress={() =>
            authorize(
              activeAccount?.clientId ??
                accounts.data?.accounts?.[0]?.clientId ??
                null,
            )
          }
        />
        {busy && (
          <Button
            title={t('Cancel sign-in', 'إلغاء تسجيل الدخول')}
            secondary
            onPress={() => Native.chatCancel()}
          />
        )}
        <Button
          title={t('Manage ChatGPT usage', 'إدارة استخدام ChatGPT')}
          secondary
          onPress={() => Linking.openURL('https://chatgpt.com/settings/usage')}
        />
      </Card>
      <Card>
        <Title>{t('MemoMind & reminders', 'MemoMind والتذكيرات')}</Title>
        <Button
          title={t('Glasses companion', 'رفيق النظارة')}
          onPress={() => navigation.navigate('Glasses')}
        />
        <Body muted>
          {t(
            'Pair and manage your glasses in the official MemoMind app. Enable Nexus notification forwarding there.',
            'اربط النظارة وأدرها من تطبيق MemoMind الرسمي، وفعّل عرض إشعارات Nexus من هناك.',
          )}
        </Body>
        <View style={{ marginVertical: 15, gap: 8 }}>
          <Tag
            text={
              status.data?.notifications
                ? t('Notifications allowed', 'الإشعارات مسموحة')
                : t('Notifications disabled', 'الإشعارات معطلة')
            }
          />
          <Tag
            text={
              status.data?.exactAlarms
                ? t('Exact alarms available', 'التنبيهات الدقيقة متاحة')
                : t('Inexact alarm fallback', 'تنبيهات غير دقيقة')
            }
          />
        </View>
        <Button
          title={t('Enable notifications', 'تفعيل الإشعارات')}
          secondary
          onPress={permission}
        />
        <Button
          title={t('Exact alarm access', 'السماح بالتنبيهات الدقيقة')}
          secondary
          onPress={() => Native.exactAlarmSettings()}
        />
        <Button
          title={t('Manage reminders', 'إدارة التذكيرات')}
          secondary
          onPress={() => navigation.navigate('Reminders')}
        />
      </Card>
      <Card>
        <Title>{t('Your data, your control', 'بياناتك تحت سيطرتك')}</Title>
        <Body muted>
          {state.pending} {t('pending changes', 'تغييرات معلقة')}
        </Body>
        <Button
          title={t('Sync & resolve conflicts', 'المزامنة ومراجعة التعارضات')}
          secondary
          onPress={() => navigation.navigate('Sync')}
        />
        <Button
          title={t('Export my data', 'تصدير بياناتي')}
          secondary
          onPress={() =>
            Native.exportReport('account', 'json').catch(e =>
              setError(e.message),
            )
          }
        />
        <Button
          title={t('Open Nexus dashboard', 'فتح لوحة Nexus')}
          secondary
          onPress={() => Linking.openURL(state.session!.baseUrl)}
        />
        <Button
          title={t('Sign out of Nexus', 'تسجيل الخروج من Nexus')}
          secondary
          onPress={async () => {
            try {
              await Native.ensureSynced();
              try {
                await request('/auth/logout', {});
              } catch (e: any) {
                if (e.status !== 401) throw e;
              }
              await Native.signOut();
              state.set({ session: null });
              cache.clear();
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        />
      </Card>
      {editing && form && (
        <Sheet
          visible
          title={t('Your preferences', 'تفضيلاتك')}
          onClose={() => setEditing(false)}
        >
          <ErrorBox error={save.error} />
          <Select
            label={t('Language', 'اللغة')}
            value={form.language}
            onChange={v => setForm({ ...form, language: v })}
            options={[
              { value: 'en', label: 'English' },
              { value: 'ar', label: 'العربية' },
              { value: 'ar-EG', label: 'العربية المصرية' },
            ]}
          />
          <Select
            label={t('Appearance', 'المظهر')}
            value={form.theme}
            onChange={v => setForm({ ...form, theme: v })}
            options={['system', 'light', 'dark'].map(v => ({
              value: v,
              label: v,
            }))}
          />
          <Input
            label={t('Quiet hours start', 'بداية ساعات الهدوء')}
            value={form.quietStart}
            onChangeText={v => setForm({ ...form, quietStart: v })}
          />
          <Input
            label={t('Quiet hours end', 'نهاية ساعات الهدوء')}
            value={form.quietEnd}
            onChangeText={v => setForm({ ...form, quietEnd: v })}
          />
          <Input
            label={t('Daily notification limit', 'الحد اليومي للتنبيهات')}
            value={String(form.dailyNotificationLimit)}
            keyboardType="numeric"
            onChangeText={v =>
              setForm({ ...form, dailyNotificationLimit: Number(v) })
            }
          />
          <Title>
            {t('Remember my personal context', 'تذكر سياقي الشخصي')}
          </Title>
          <View
            style={[
              styles.row,
              { justifyContent: 'space-between', marginVertical: 12 },
            ]}
          >
            <Body>{t('Companion memory', 'ذاكرة رفيقك')}</Body>
            <Switch
              value={form.companionMemory !== false}
              onValueChange={companionMemory =>
                setForm({ ...form, companionMemory })
              }
            />
          </View>
          <Body muted style={{ marginBottom: 18 }}>
            {t(
              'Use relevant personal, family, learning and worship records to help me. A saved item I open in a conversation is included for that request.',
              'استخدم السجلات الشخصية والعائلية والتعليمية والدينية المناسبة لمساعدتي. العنصر الذي أفتحه في المحادثة يُضم لهذا الطلب.',
            )}
          </Body>
          <Title>
            {t('Additional AI context permissions', 'صلاحيات سياق إضافية')}
          </Title>
          {[
            [
              'proactiveBriefing',
              t('Prepare my daily briefing', 'جهز ملخص يومي'),
            ],
            [
              'autoOrganizeImports',
              t(
                'Connect shared meeting results automatically',
                'اربط نتائج الاجتماعات المشتركة تلقائياً',
              ),
            ],
            [
              'backgroundCompanion',
              t(
                'Let my companion work in the background',
                'اسمح لرفيقي بالعمل في الخلفية',
              ),
            ],
          ].map(([key, label]) => (
            <View
              key={key}
              style={[
                styles.row,
                { justifyContent: 'space-between', marginVertical: 12 },
              ]}
            >
              <Body style={{ flex: 1 }}>{label}</Body>
              <Switch
                value={form[key] !== false}
                onValueChange={value => setForm({ ...form, [key]: value })}
              />
            </View>
          ))}
          <Body muted>
            {t(
              'Android schedules background checks when network and battery allow. No microphone or continuous listening is used.',
              'يجدول أندرويد العمل عند توفر الشبكة والبطارية. لا يستخدم الميكروفون أو الاستماع المستمر.',
            )}
          </Body>
          <Body muted style={{ marginBottom: 18 }}>
            {t(
              'For additional background context, both a classification and module must be checked. Restricted records are never included automatically.',
              'يمكن إرسال التصنيفات والوحدات المحددة فقط إلى ChatGPT. لا تختَر بيانات العمل السرية إلا بإذن.',
            )}
          </Body>
          {classifications.map(value => (
            <View
              key={value}
              style={[
                styles.row,
                { justifyContent: 'space-between', marginBottom: 12 },
              ]}
            >
              <Body>{value}</Body>
              <Switch
                value={form.aiClassifications.includes(value)}
                onValueChange={v =>
                  setForm({
                    ...form,
                    aiClassifications: v
                      ? [...form.aiClassifications, value]
                      : form.aiClassifications.filter(
                          (x: string) => x !== value,
                        ),
                  })
                }
              />
            </View>
          ))}
          <Title>{t('Allowed modules', 'الوحدات المسموحة')}</Title>
          {modules.map(value => (
            <View
              key={value}
              style={[
                styles.row,
                { justifyContent: 'space-between', marginBottom: 12 },
              ]}
            >
              <Body>{value}</Body>
              <Switch
                value={form.aiModules.includes(value)}
                onValueChange={v =>
                  setForm({
                    ...form,
                    aiModules: v
                      ? [...form.aiModules, value]
                      : form.aiModules.filter((x: string) => x !== value),
                  })
                }
              />
            </View>
          ))}
          <Button
            title={t('Save preferences', 'حفظ التفضيلات')}
            busy={save.isPending}
            onPress={() => save.mutate()}
          />
        </Sheet>
      )}
    </Page>
  );
}
