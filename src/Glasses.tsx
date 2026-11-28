import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Native } from './native';
import { request } from './services';
import { ensureGlassesSession } from './glassesAutomation';
import {
  Page,
  Heading,
  Card,
  Title,
  Body,
  Button,
  Input,
  Tag,
  ErrorBox,
  useT,
} from './ui';

export function GlassesButton({
  recordId,
  title,
  text,
  module = 'assistant',
}: {
  recordId?: string;
  title?: string;
  text?: string;
  module?: string;
}) {
  const t = useT(),
    [busy, setBusy] = useState(false);
  return (
    <Button
      secondary
      busy={busy}
      title={t('Show on glasses', 'اعرض على النظارة')}
      onPress={async () => {
        setBusy(true);
        try {
          await request('/wearables/cards', {
            id: await Native.uuid(),
            ...(recordId
              ? { recordId }
              : { title, text: text?.slice(0, 8000), module }),
          });
          Alert.alert(
            t('Ready for your glasses', 'جاهز للنظارة'),
            t(
              'Open the Nexus plugin in MemoMind. This card is queued there; delivery depends on the glasses connection.',
              'افتح إضافة Nexus في MemoMind. البطاقة جاهزة ويتوقف عرضها على اتصال النظارة.',
            ),
          );
        } catch (e: any) {
          Alert.alert('Glasses', e.message);
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}
export function GlassesScreen() {
  const t = useT(),
    cache = useQueryClient(),
    [code, setCode] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const devices = useQuery({
    queryKey: ['glasses'],
    queryFn: () => request('/wearables'),
    refetchInterval: 15000,
  });
  const feed = useQuery({
    queryKey: ['glasses-feed'],
    queryFn: () => request('/wearables/preview'),
    refetchInterval: 30000,
  });
  const session = useQuery({
    queryKey: ['glasses-session'],
    queryFn: async () => JSON.parse(await Native.glassesSessionStatus()),
    refetchInterval: 5000,
  });
  const device = devices.data?.items?.find(
    (d: any) => !d.revoked_at && Date.parse(d.expires_at) > Date.now(),
  );
  const fresh =
    device && Date.now() - Date.parse(device.last_seen_at ?? '') < 90000;
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await fn();
      await cache.invalidateQueries({ queryKey: ['glasses'] });
      await cache.invalidateQueries({ queryKey: ['glasses-session'] });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page
      onRefresh={() => {
        devices.refetch();
        feed.refetch();
        session.refetch();
      }}
      refresh={devices.isRefetching}
    >
      <Heading
        title={t('Within sight.', 'أمام عينيك.')}
        subtitle={t(
          'Nexus brings useful context into MemoMind.',
          'يعرض Nexus ما يفيدك داخل MemoMind.',
        )}
      />
      <ErrorBox error={error || devices.error} />
      <Card>
        <Title>{t('Your glasses companion', 'رفيقك على النظارة')}</Title>
        <View style={{ marginVertical: 12 }}>
          <Tag
            text={
              fresh
                ? device.state.connected
                  ? t('Glasses connected', 'النظارة متصلة')
                  : t(
                      'Plugin connected · waiting for glasses',
                      'الإضافة متصلة · في انتظار النظارة',
                    )
                : device
                ? t(
                    'Waiting for the MemoMind plugin',
                    'في انتظار إضافة MemoMind',
                  )
                : t('Connect once in MemoMind', 'اربط مرة واحدة من MemoMind')
            }
          />
        </View>
        <Body muted>
          {t(
            'Prayer, remembrance, commitments, lessons and briefings arrive as short pages. Use the glasses button to turn pages or choose an action.',
            'تظهر الصلاة والأذكار والالتزامات والدروس والإحاطات في صفحات قصيرة. استخدم زر النظارة للتنقل واختيار الإجراء.',
          )}
        </Body>
        <Button
          title={t('Open MemoMind', 'افتح MemoMind')}
          onPress={() =>
            act(async () => {
              await ensureGlassesSession();
              await Native.openMemoMind();
            })
          }
          busy={busy}
        />
        {!device && (
          <>
            <Body muted>
              {t(
                'After installing the Nexus plugin in MemoMind, enter its connection code here. No account password is needed.',
                'بعد تثبيت إضافة Nexus في MemoMind، أدخل رمز الربط الظاهر فيها هنا. لا تحتاج إلى كلمة مرور.',
              )}
            </Body>
            <Input
              label={t('Connection code', 'رمز الربط')}
              value={code}
              onChangeText={setCode}
            />
            <Button
              title={t('Connect glasses companion', 'ربط رفيق النظارة')}
              busy={busy}
              onPress={() =>
                act(async () => {
                  await request('/wearables/link', { code });
                  await ensureGlassesSession();
                })
              }
            />
          </>
        )}
        {device && (
          <Body muted>
            {fresh && device.state.displayAccepted
              ? t(
                  'MemoMind accepted the last display command. Physical visibility still needs checking on the glasses.',
                  'قبل MemoMind آخر أمر عرض. يلزم التحقق من ظهوره فعليًا على النظارة.',
                )
              : t(
                  'Your information remains saved while the plugin or glasses are disconnected.',
                  'تظل معلوماتك محفوظة عند انقطاع اتصال الإضافة أو النظارة.',
                )}
          </Body>
        )}
      </Card>
      <Card>
        <Title>
          {t('Automatic ChatGPT handoff', 'تسليم تلقائي إلى ChatGPT')}
        </Title>
        <Body muted>
          {t(
            'After linking, opening Nexus automatically enables a two-hour responsive window. Requests from the Nexus plugin start ChatGPT on this phone; saved answers return automatically. Outside this window, Android schedules background checks and delivery can be delayed.',
            'بعد الربط، يفعّل فتح Nexus نافذة استجابة لساعتين تلقائيًا. تبدأ طلبات إضافة Nexus العمل على ChatGPT في هذا الهاتف وتعود الإجابات المحفوظة تلقائيًا. خارج النافذة، يجدول أندرويد الفحص في الخلفية وقد يتأخر التسليم.',
          )}
        </Body>
        <Button
          title={
            session.data?.automatic !== false
              ? t('Pause fast handoff', 'إيقاف التسليم السريع مؤقتًا')
              : t('Resume fast handoff', 'استئناف التسليم السريع')
          }
          busy={busy}
          onPress={() =>
            act(async () => {
              await Native.glassesSession(session.data?.automatic === false);
            })
          }
        />
      </Card>
      <Card>
        <Title>{t('Ready for your glasses', 'جاهز للنظارة')}</Title>
        <Body muted>
          {t(
            'These cards are gathered automatically from your saved context. Restricted content is excluded.',
            'تُجمع هذه البطاقات تلقائيًا من معلوماتك المحفوظة مع استبعاد المحتوى المقيد.',
          )}
        </Body>
        <ErrorBox error={feed.error} />
        {feed.data?.cards?.slice(0, 6).map((c: any) => (
          <View key={c.id} style={{ marginTop: 16 }}>
            <Title>{c.title}</Title>
            <Body muted>
              {c.text.slice(0, 160)}
              {c.text.length > 160 ? '…' : ''}
            </Body>
          </View>
        ))}
      </Card>
      {device && (
        <Button
          secondary
          title={t('Disconnect this plugin', 'فصل هذه الإضافة')}
          onPress={() =>
            act(async () => {
              await request(`/wearables/${device.id}`, {}, 'DELETE');
              await Native.glassesSession(false);
            })
          }
        />
      )}
    </Page>
  );
}
