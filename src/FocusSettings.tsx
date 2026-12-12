import React, { useEffect, useState } from 'react';
import { View, Switch, Linking, PermissionsAndroid } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Page,
  Heading,
  Card,
  Title,
  Body,
  Button,
  Select,
  ErrorBox,
  useT,
} from './ui';
import { Native, cached, saveCache } from './native';
import { read, request, synchronize } from './services';
import { useApp } from './state';
import { processAI } from './inference';
import {calendarPermission,syncDeviceIntelligence} from './deviceIntelligence';
export function FocusSettings({ navigation }: any) {
  const t = useT(),
    cache = useQueryClient(),
    q = useQuery({ queryKey: ['settings'], queryFn: () => read('/settings') }),
    [accounts, setAccounts] = useState<any[]>([]),
    [models, setModels] = useState<any[]>([]),
    [selected, setSelected] = useState(''),
    [safe, setSafe] = useState(false),
    [error, setError] = useState<any>(null),
    [busy, setBusy] = useState(false);
  const [widgetTitles,setWidgetTitles]=useState(false),[widgetMessage,setWidgetMessage]=useState('');
  useEffect(()=>{if(Native.widgetInfo)void Native.widgetInfo().then(raw=>setWidgetTitles(JSON.parse(raw).agendaTitles)).catch(setError);},[]);
  const active = accounts.find(a => a.active && a.authorized),
    prefs = q.data?.preferences;
  async function refresh() {
    const a = JSON.parse(await Native.chatAccounts());
    setAccounts(a.accounts ?? []);
    const account = a.accounts?.find((x: any) => x.active && x.authorized);
    if (account) {
      setSafe(
        (await cached<any>('chatgpt-usage-safety:' + account.clientId))
          ?.creditUseDisabled === true,
      );
      setModels(
        (JSON.parse(await Native.chatModels()).models ?? []).filter(
          (m: any) => m.visibility === 'list',
        ),
      );
      setSelected(
        (await cached<string>('chatgpt-model:' + account.clientId)) ?? '',
      );
    }
  }
  useEffect(() => {
    void refresh().catch(setError);
  }, []);
  async function save(patch: any) {
    try {
      const result = await request(
        '/settings',
        { version: q.data.version, preferences: { ...prefs, ...patch } },
        'PUT',
      );
      cache.setQueryData(['settings'], result);
      useApp
        .getState()
        .set({
          language: result.preferences.language,
          theme: result.preferences.theme,
        });
      await saveCache('/settings', result);
      await syncDeviceIntelligence(true);
      await synchronize();
      void cache.invalidateQueries();
    } catch (e) {
      setError(e);
    }
  }
  async function authorize() {
    setBusy(true);
    setError(null);
    try {
      await Native.chatAuthorize(
        accounts.find(a => a.active)?.clientId ?? null,
      );
      await refresh();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page>
      <Heading
        title={t('Your space', 'مساحتك')}
        subtitle={t(
          'Connected intelligence. Private by design.',
          'ذكاء متصل. خصوصية من الأساس.',
        )}
      />
      <ErrorBox error={error || q.error} />
      <Card>
        <Title>{t('Nexus on your home screen','نيكسس على شاشتك الرئيسية')}</Title>
        <Body muted>{t('A full-page widget for recording, your agenda, automatic memory and conversation PDFs. Resize it to fit your screen.','أداة بملء الصفحة للتسجيل وجدولك والذاكرة التلقائية وملفات PDF للمحادثات. غيّر حجمها لتناسب شاشتك.')}</Body>
        <Button title={t('Add home-screen widget','إضافة الأداة للشاشة الرئيسية')} onPress={async()=>{try{const offered=await Native.widgetPin();setWidgetMessage(offered?t('Confirm placement on your home screen, then drag the edges to resize.','أكد وضع الأداة على شاشتك الرئيسية، ثم اسحب الأطراف لتغيير الحجم.'):t('Long-press your home screen, choose Widgets, then Nexus.','اضغط مطولًا على الشاشة الرئيسية واختر الأدوات ثم نيكسس.'));}catch(e){setError(e);}}}/>
        {!!widgetMessage&&<Body muted>{widgetMessage}</Body>}
        <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
          <Body style={{flex:1}}>{t('Show event titles on the widget','عرض عناوين المواعيد على الأداة')}</Body>
          <Switch value={widgetTitles} onValueChange={async value=>{try{await Native.widgetAgendaTitles(value);setWidgetTitles(value);}catch(e){setError(e);}}}/>
        </View>
        <Body muted>{t('Event titles are hidden by default. Conversation text and memory contents stay inside the app.','عناوين المواعيد مخفية افتراضيًا. نصوص المحادثات ومحتويات الذاكرة تبقى داخل التطبيق.')}</Body>
      </Card>
      <Card>
        <Title>ChatGPT</Title>
        <Body muted>
          {active
            ? active.email
            : t(
                'Connect once to bring intelligence to your conversations. Credentials stay on this phone.',
                'اربط حسابك مرة واحدة لتحليل محادثاتك. تظل بيانات الدخول على هذا الهاتف.',
              )}
        </Body>
        <Button
          title={
            active
              ? t('Reconnect ChatGPT', 'إعادة ربط ChatGPT')
              : t('Continue with ChatGPT', 'المتابعة باستخدام ChatGPT')
          }
          busy={busy}
          onPress={authorize}
        />
        {active && (
          <>
            <Body muted>
              {t(
                'In ChatGPT Settings → Usage, turn off app credit use and automatic credit purchases. Nexus cannot read those account controls.',
                'في إعدادات ChatGPT ← الاستخدام، عطّل استخدام الرصيد للتطبيقات والشراء التلقائي. لا يستطيع نيكسس قراءة هذه الإعدادات.',
              )}
            </Body>
            <Button
              secondary
              title={t('Open ChatGPT settings', 'فتح إعدادات ChatGPT')}
              onPress={() => Linking.openURL('https://chatgpt.com/#settings')}
            />
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
            >
              <Body style={{ flex: 1 }}>
                {t(
                  'I checked that additional credit use and purchases are off',
                  'تحققت من تعطيل استخدام الرصيد الإضافي والشراء التلقائي',
                )}
              </Body>
              <Switch
                value={safe}
                onValueChange={async value => {
                  await saveCache('chatgpt-usage-safety:' + active.clientId, {
                    creditUseDisabled: value,
                    confirmedAt: new Date().toISOString(),
                  });
                  setSafe(value);
                  if (value) void processAI();
                }}
              />
            </View>
            <Body muted>
              {t(
                'This is your confirmation, not an account billing guarantee. Plan limits pause processing. There is no paid API fallback.',
                'هذا تأكيد منك وليس ضمانًا للفوترة. حدود الخطة توقف المعالجة. لا يوجد بديل API مدفوع.',
              )}
            </Body>
            {models.length > 0 && (
              <Select
                label={t('Model', 'النموذج')}
                value={selected || models[0].slug}
                options={models.map(m => ({
                  value: m.slug,
                  label: m.display_name,
                }))}
                onChange={async value => {
                  setSelected(value);
                  await saveCache('chatgpt-model:' + active.clientId, value);
                }}
              />
            )}
            <Button
              secondary
              title={t(
                'Disconnect on this phone',
                'قطع الاتصال على هذا الهاتف',
              )}
              onPress={async () => {
                await Native.chatDisconnect(active.clientId);
                await refresh();
              }}
            />
          </>
        )}
      </Card>
      {prefs && (
        <>
          <Card>
            <Title>{t('Privacy & automation', 'الخصوصية والأتمتة')}</Title>
            {[
              [
                'automaticAnalysis',
                t(
                  'Automatically save memories from authorized conversations',
                  'حفظ الذكريات من المحادثات المصرح بها تلقائيًا',
                ),
              ],
              [
                'backgroundCompanion',
                t(
                  'Process when Android permits background work',
                  'المعالجة عندما يسمح أندرويد بالعمل في الخلفية',
                ),
              ],
              [
                'companionMemory',
                t(
                  'Use permanent memory in Ask',
                  'استخدام الذاكرة الدائمة في المحادثات',
                ),
              ],
              [
                'calendarSync',
                t(
                  'Sync calendar for agendas and preparation',
                  'مزامنة التقويم للجدول والتحضير',
                ),
              ],
              ['watchPreview',t('Show agenda and answers on my watch','عرض الجدول والإجابات على ساعتي')],
            ].map(([key, label]) => (
              <View
                key={key}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  marginVertical: 10,
                }}
              >
                <Body style={{ flex: 1 }}>{label}</Body>
                <Switch
                  value={prefs[key] === true}
                  onValueChange={async value => {try{if(key==='calendarSync'&&value&&!await calendarPermission())throw new Error(t('Calendar permission was not granted.','لم يُمنح إذن التقويم.'));await save({ [key]: value });}catch(e){setError(e);}}}
                />
              </View>
            ))}
            <Body muted>
              {t(
                'Choose which conversations may be sent to ChatGPT. Restricted recordings remain local.',
                'حدد المحادثات التي يمكن إرسالها إلى ChatGPT. تبقى التسجيلات المقيدة محلية.',
              )}
            </Body>
            {[
              ['personal', t('Personal', 'شخصية')],
              ['professional', t('Professional', 'مهنية')],
              ['family', t('Family conversations', 'محادثات عائلية')],
              ['religious', t('Religious conversations', 'محادثات دينية')],
            ].map(([key, label]) => (
              <View
                key={key}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginVertical: 8,
                }}
              >
                <Body>{label}</Body>
                <Switch
                  value={prefs.aiClassifications.includes(key)}
                  onValueChange={value =>
                    save({
                      aiClassifications: value
                        ? [...prefs.aiClassifications, key]
                        : prefs.aiClassifications.filter(
                            (x: string) => x !== key,
                          ),
                      aiModules: [
                        'memory',
                        'meetings',
                        'projects',
                        'assistant',
                      ],
                    })
                  }
                />
              </View>
            ))}
          </Card>
          <Card>
            <Title>{t('Appearance', 'المظهر')}</Title>
            <Select
              label={t('Theme', 'السمة')}
              value={prefs.theme}
              options={[
                { value: 'system', label: t('System', 'النظام') },
                { value: 'light', label: t('Light', 'فاتح') },
                { value: 'dark', label: t('Dark', 'داكن') },
              ]}
              onChange={theme => save({ theme })}
            />
            <Select
              label={t('Language', 'اللغة')}
              value={prefs.language}
              options={[
                { value: 'en', label: 'English' },
                { value: 'ar', label: 'العربية' },
                { value: 'ar-EG', label: 'العربية المصرية' },
              ]}
              onChange={language => save({ language })}
            />
          </Card>
        </>
      )}
      <Button
        secondary
        title={t('Phone & Galaxy Watch', 'الهاتف وGalaxy Watch')}
        onPress={() => navigation.navigate('Recorder', { section: 'watch' })}
      />
      <Button
        secondary
        title={t(
          'Recording, quiet hours & storage',
          'التسجيل وساعات الهدوء والتخزين',
        )}
        onPress={() => navigation.navigate('Recorder', { section: 'settings' })}
      />
      <Button
        secondary
        title={t('Sync & recovery', 'المزامنة والاستعادة')}
        onPress={() => navigation.navigate('Sync')}
      />
      <Button
        secondary
        title={t('Processing activity', 'نشاط المعالجة')}
        onPress={() => navigation.navigate('Activity')}
      />
      <Body muted style={{ marginTop: 22 }}>
        {t(
          'Your server stores recordings, transcripts, memories and chats. ChatGPT receives only authorized context. Archiving keeps history; permanent deletion removes active records. Backups expire separately.',
          'يخزن خادمك التسجيلات والنصوص والذكريات والمحادثات. يستقبل ChatGPT السياق المصرح به فقط. الأرشفة تحفظ السجل، والحذف الدائم يزيل السجلات النشطة. تنتهي النسخ الاحتياطية بشكل منفصل.',
        )}
      </Body>
    </Page>
  );
}
