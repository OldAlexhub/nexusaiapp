import { useCapture, startCaptureBridge, stopCaptureBridge } from './captureBridge';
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
  const capture = useCapture();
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
        <Title>{t('Nexus on your glasses', 'Nexus على نظارتك')}</Title>
        <Body muted>{t('Requests go directly to your Nexus server and answers return to the plugin automatically. Start Day Capture in the MemoMind plugin to transcribe on this phone and organize memories and follow-ups.', 'تصل طلباتك مباشرة إلى خادم Nexus وتعود الإجابات إلى الإضافة تلقائيًا. ابدأ تسجيل اليوم في إضافة MemoMind لتحويل الصوت إلى نص على هذا الهاتف وتنظيم الذكريات والمتابعات.')}</Body>
      </Card>
      <Card>
        <Title>{t('On-device transcription', 'تحويل الصوت إلى نص على الهاتف')}</Title>
        <Body>{capture.phase}</Body>
        <Body muted>{t('Start here, then open Day Capture in the MemoMind plugin. Speech recognition runs on this phone; only text is sent to Nexus. Android can limit background sessions. Reopen Nexus to resume after a stop.', 'ابدأ هنا ثم افتح تسجيل اليوم في إضافة MemoMind. يعمل التعرف على الكلام على هذا الهاتف ويُرسل النص فقط إلى Nexus. قد يحد أندرويد من العمل في الخلفية. افتح Nexus مجددًا للاستئناف بعد التوقف.')}</Body>
        <ErrorBox error={capture.error} />
        <Button title={capture.enabled ? t('Stop transcription', 'إيقاف تحويل الصوت') : t('Start on-device transcription', 'بدء تحويل الصوت على الهاتف')} busy={busy} onPress={() => act(capture.enabled ? stopCaptureBridge : startCaptureBridge)} />
        <Button title={t('Open MemoMind', 'فتح MemoMind')} secondary onPress={() => Native.openMemoMind()} />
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
