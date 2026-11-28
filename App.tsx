import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  AppState,
  StatusBar,
  useWindowDimensions,
  Share,
} from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  NavigationContainer,
  DefaultTheme,
  DarkTheme,
} from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
  useMutation,
} from '@tanstack/react-query';
import {
  Home,
  Sparkles,
  Layers,
  BookOpen,
  Settings as SettingsIcon,
  Plus,
  Moon,
  Glasses,
  Users,
  Brain,
  FolderKanban,
  MessageSquare,
  Bell,
  BarChart3,
  ChevronRight,
  Leaf,
} from 'lucide-react-native';
import { DateTime } from 'luxon';
import { Native, nativeEvents, cached } from './src/native';
import { NEXUS_BASE_URL } from './src/config';
import { useApp, type Session } from './src/state';
import { read, request, synchronize, refreshGeography } from './src/services';
import { prayerDay } from './shared/core/prayer';
import type { Kind, LifeRecord } from './shared/core/index';
import {
  Page,
  Heading,
  Card,
  Body,
  Title,
  Button,
  Input,
  ErrorBox,
  Empty,
  Tag,
  styles,
  useColors,
  useT,
} from './src/ui';
import { ModuleScreen, Editor, Detail, ImportSheet } from './src/Records';
import { PrayerScreen } from './src/Prayer';
import { AssistantScreen } from './src/Assistant';
import { SettingsScreen, SyncScreen } from './src/Settings';
import { RemindersScreen } from './src/Reminders';
import { ReportsScreen } from './src/Reports';
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30000 } },
});
const Tabs = createBottomTabNavigator(),
  Stack = createNativeStackNavigator();
function Login() {
  const c = useColors(),
    state = useApp(),
    [baseUrl, setBaseUrl] = useState(NEXUS_BASE_URL),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState('');
  const mutation = useMutation({
    mutationFn: async () => {
      const url = baseUrl.replace(/\/+$/, '');
      if (
        !/^https:\/\/[^\s]+$/.test(url) &&
        !(__DEV__ && /^http:\/\/[^\s]+$/.test(url))
      )
        throw new Error('Use the HTTPS address of your Nexus installation.');
      const response = await request(
        '/auth/login',
        { identifier: email, password, deviceName: 'Android phone' },
        'POST',
        { baseUrl: url, token: '', ownerId: '', name: '' },
      );
      const session: Session = {
        baseUrl: url,
        token: response.token,
        ownerId: response.user.id,
        name: response.user.display_name,
      };
      await Native.setSession(JSON.stringify(session));
      return session;
    },
    onSuccess: session => state.set({ session }),
  });
  return (
    <Page>
      <View style={{ paddingTop: 30, paddingBottom: 38 }}>
        <View style={[styles.row, { marginBottom: 45 }]}>
          <View
            style={{
              backgroundColor: '#1B7068',
              width: 44,
              height: 44,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Glasses color="#fff" size={25} />
          </View>
          <Text
            style={{
              fontSize: 28,
              fontWeight: '700',
              letterSpacing: -1,
              color: c.text,
            }}
          >
            Nexus{' '}
            <Text style={{ fontSize: 13, letterSpacing: 1, color: c.muted }}>
              LIFE AI
            </Text>
          </Text>
        </View>
        <Heading
          title={'Your life.\nA little lighter.'}
          subtitle="A personal companion for your MemoMind One glasses."
        />
        <Card style={{ backgroundColor: c.soft, borderColor: c.soft }}>
          <Body>Remember what matters. Be present for the rest.</Body>
        </Card>
      </View>
      <Title>Connect to your Nexus</Title>
      <Body muted style={{ marginBottom: 22 }}>
        Use the address and owner account configured on your Nexus server.
      </Body>
      <ErrorBox error={mutation.error} />
      <Input
        label="Nexus address"
        value={baseUrl}
        onChangeText={setBaseUrl}
        keyboardType="url"
        placeholder={NEXUS_BASE_URL}
      />
      <Input
        label="Username or email"
        value={email}
        onChangeText={setEmail}
        keyboardType="default"
      />
      <Input
        label="Password"
        value={password}
        onChangeText={setPassword}
        secret
      />
      <Button
        title="Connect my space"
        busy={mutation.isPending}
        onPress={() => mutation.mutate()}
      />
      <Body muted style={{ fontSize: 12, marginTop: 20, textAlign: 'center' }}>
        Your credentials are protected with Android Keystore. Your personal
        records remain on Nexus.
      </Body>
    </Page>
  );
}
function Today({ navigation }: any) {
  const t = useT(),
    c = useColors(),
    state = useApp(),
    cache = useQueryClient(),
    query = useQuery({ queryKey: ['today'], queryFn: () => read('/today') }),
    settings = useQuery({
      queryKey: ['settings'],
      queryFn: () => read('/settings'),
    }),
    [capture, setCapture] = useState<Kind | null>(null),
    [selected, setSelected] = useState<LifeRecord | null>(null),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(interval);
  }, []);
  let next: any = null;
  if (settings.data?.prayer) {
    try {
      const p = settings.data.prayer,
        date = DateTime.fromMillis(now).setZone(p.timezone);
      next = [
        ...prayerDay(p, date.toISODate()!).prayers,
        ...prayerDay(p, date.plus({ days: 1 }).toISODate()!).prayers,
      ].find(v => v.name !== 'sunrise' && v.at && Date.parse(v.at) > now);
    } catch {}
  }
  const minutes = next?.at
    ? Math.floor((Date.parse(next.at) - now) / 60000)
    : 0;
  async function refresh() {
    try {
      await synchronize();
      await refreshGeography();
    } catch {}
    cache.invalidateQueries();
  }
  return (
    <Page onRefresh={refresh} refresh={query.isRefetching}>
      <View
        style={[
          styles.row,
          { justifyContent: 'space-between', marginBottom: 25 },
        ]}
      >
        <Text
          style={{
            fontSize: 23,
            fontWeight: '700',
            letterSpacing: -0.8,
            color: c.text,
          }}
        >
          Nexus
          <Text style={{ fontSize: 10, letterSpacing: 1.5, color: c.muted }}>
            {' '}
            LIFE AI
          </Text>
        </Text>
        <Pressable
          onPress={() => navigation.navigate('Reminders')}
          accessibilityLabel={t('Reminders', 'التذكيرات')}
          style={{ padding: 10 }}
        >
          <Bell size={22} color={c.text} />
        </Pressable>
      </View>
      <Heading
        eyebrow={DateTime.now()
          .setLocale(state.language)
          .toLocaleString({ weekday: 'long', month: 'long', day: 'numeric' })}
        title={t(
          `A little clarity, ${state.session?.name.split(' ')[0]}.`,
          `يوم أوضح، ${state.session?.name.split(' ')[0]}.`,
        )}
        subtitle={t('Make room for what matters.', 'مساحة لما يهمك.')}
      />
      {state.offline && (
        <Card>
          <Body>
            {t(
              'Offline · showing your saved information',
              'بدون اتصال · نعرض بياناتك المحفوظة',
            )}
          </Body>
        </Card>
      )}
      <Card
        style={{ backgroundColor: c.soft, borderColor: c.soft, padding: 25 }}
      >
        <View style={[styles.row, { marginBottom: 15 }]}>
          <Leaf size={19} color={c.primary} />
          <Tag text={t('TODAY, WITH INTENTION', 'يومك، بوعي')} />
        </View>
        <Title>
          {query.data?.priorities?.[0]?.title ??
            t('A little less on your mind.', 'أقل مما يشغل بالك.')}
        </Title>
        <Body muted style={{ marginBottom: 18 }}>
          {t(
            'Capture a thought, keep a promise, or take the next meaningful step.',
            'احفظ فكرة، أو أوفِ بوعد، أو اتخذ خطوتك التالية.',
          )}
        </Body>
        <Button
          title={t('Capture a thought', 'احفظ فكرة')}
          onPress={() => setCapture('memory')}
          icon={<Plus size={18} color="#fff" />}
        />
      </Card>
      <Pressable onPress={() => navigation.navigate('Prayer')}>
        <Card>
          <View
            style={[
              styles.row,
              { justifyContent: 'space-between', marginBottom: 16 },
            ]}
          >
            <Title>{t('Your next prayer', 'الصلاة القادمة')}</Title>
            <Moon color={c.primary} size={23} />
          </View>
          {next ? (
            <>
              <View style={[styles.row, { justifyContent: 'space-between' }]}>
                <Body
                  style={{
                    fontSize: 24,
                    fontWeight: '600',
                    textTransform: 'capitalize',
                  }}
                >
                  {next.name}
                </Body>
                <Body style={{ fontSize: 24, fontWeight: '600' }}>
                  {minutes >= 60 ? `${Math.floor(minutes / 60)}h ` : ''}
                  {minutes % 60}m
                </Body>
              </View>
              <Body muted style={{ marginTop: 12, fontSize: 14 }}>
                {next.local} · {settings.data?.prayer.timezone}
              </Body>
            </>
          ) : (
            <Body muted>
              {t(
                'Choose your location and calculation method.',
                'اختر موقعك وطريقة الحساب.',
              )}
            </Body>
          )}
        </Card>
      </Pressable>
      <View
        style={[
          styles.row,
          { justifyContent: 'space-between', marginTop: 9, marginBottom: 15 },
        ]}
      >
        <Title>{t('Your priorities', 'أولوياتك')}</Title>
        <Pressable
          onPress={() => setCapture('task')}
          accessibilityLabel={t('Add commitment', 'إضافة التزام')}
          style={{ padding: 8 }}
        >
          <Plus color={c.primary} />
        </Pressable>
      </View>
      <ErrorBox error={query.error} />
      {query.data?.priorities?.length ? (
        query.data.priorities.map((r: LifeRecord) => (
          <Pressable key={r.id} onPress={() => setSelected(r)}>
            <Card>
              <Body style={{ fontWeight: '600' }}>{r.title}</Body>
              <Body muted style={{ fontSize: 13, marginTop: 8 }}>
                {r.data.owner ?? t('Owner not set', 'المسؤول غير محدد')}
                {r.due_at
                  ? ` · ${new Date(r.due_at).toLocaleDateString()}`
                  : ''}
              </Body>
            </Card>
          </Pressable>
        ))
      ) : (
        <Empty
          title={t('A clear starting point', 'بداية واضحة')}
          message={t(
            'Your confirmed commitments will appear here.',
            'ستظهر التزاماتك المؤكدة هنا.',
          )}
        />
      )}
      <Title>{t('On the horizon', 'قريباً')}</Title>
      {query.data?.upcoming?.length ? (
        query.data.upcoming.map((r: LifeRecord) => (
          <Pressable key={r.id} onPress={() => setSelected(r)}>
            <Card>
              <Body style={{ fontWeight: '600' }}>{r.title}</Body>
              <Body muted style={{ fontSize: 14, marginTop: 7 }}>
                {r.event_at ? new Date(r.event_at).toLocaleString() : ''}
              </Body>
            </Card>
          </Pressable>
        ))
      ) : (
        <Body muted style={{ marginBottom: 23 }}>
          {t(
            'Add a family activity or meeting to plan ahead.',
            'أضف نشاطاً عائلياً أو اجتماعاً للتخطيط المسبق.',
          )}
        </Body>
      )}
      <Button
        title={t('Talk it through', 'فكر فيها مع المساعد')}
        secondary
        onPress={() => navigation.navigate('Assistant')}
      />
      <Body muted style={{ fontSize: 12, marginTop: 20, textAlign: 'center' }}>
        {state.pending} {t('pending changes', 'تغييرات معلقة')} ·{' '}
        {t('MemoMind hardware unverified', 'النظارة لم تُختبر بعد')}
      </Body>
      <Button
        title={t('Share a short briefing', '???? ?????? ??????')}
        secondary
        onPress={() => {
          const priorities = (query.data?.priorities ?? [])
            .filter(
              (r: LifeRecord) =>
                !['restricted', 'professional'].includes(r.classification),
            )
            .slice(0, 2)
            .map((r: LifeRecord) => r.title);
          const prayer = next
            ? `${next.name}: ${next.local} (${settings.data?.prayer.timezone})`
            : '';
          const message = [...priorities, prayer]
            .filter(Boolean)
            .join(' ? ')
            .slice(0, 160);
          void Share.share({
            message:
              message ||
              t('No briefing items yet.', '?? ???? ????? ?????? ???.'),
          });
        }}
      />
      {capture && <Editor kind={capture} onClose={() => setCapture(null)} />}
      {selected && (
        <Detail record={selected} onClose={() => setSelected(null)} />
      )}
    </Page>
  );
}
function Hub({ navigation, knowledge = false }: any) {
  const t = useT(),
    c = useColors();
  const entries = knowledge
    ? [
        {
          title: t('Personal academy', 'التعلم المستمر'),
          sub: t(
            'Build understanding from first principles.',
            'ابنِ فهمك من الأساس.',
          ),
          icon: BookOpen,
          module: 'academy',
        },
        {
          title: t('Islamic companion', 'رفيق العبادة'),
          sub: t(
            'Prayer, remembrance and sourced knowledge.',
            'الصلاة والذكر والمعرفة الموثقة.',
          ),
          icon: Moon,
          route: 'Prayer',
        },
        {
          title: t('Reports & reflection', 'التقارير والمراجعة'),
          sub: t('Your progress, in perspective.', 'تقدمك في صورة أوضح.'),
          icon: BarChart3,
          route: 'Reports',
        },
      ]
    : [
        {
          title: t('Memory & commitments', 'الذكريات والالتزامات'),
          sub: t(
            'Keep what matters. Follow through.',
            'احفظ المهم وتابع التزاماتك.',
          ),
          icon: Brain,
          module: 'memory',
        },
        {
          title: t('Meetings', 'الاجتماعات'),
          sub: t(
            'Bring context to your next conversation.',
            'سياق مفيد لحوارك القادم.',
          ),
          icon: MessageSquare,
          module: 'meetings',
        },
        {
          title: t('Family & relationships', 'العائلة والعلاقات'),
          sub: t('Make time for your people.', 'وقت لمن يهمونك.'),
          icon: Users,
          module: 'family',
        },
        {
          title: t('Projects', 'المشروعات'),
          sub: t('Pick up exactly where you left off.', 'تابع من حيث توقفت.'),
          icon: FolderKanban,
          module: 'projects',
        },
        {
          title: t('Reminders', 'التذكيرات'),
          sub: t(
            'A quiet nudge at the right time.',
            'تذكير هادئ في الوقت المناسب.',
          ),
          icon: Bell,
          route: 'Reminders',
        },
      ];
  return (
    <Page>
      <Heading
        title={
          knowledge
            ? t('A curious mind. A grounded life.', 'عقل فضولي. وحياة متزنة.')
            : t('Every part of your life.', 'كل جوانب حياتك.')
        }
        subtitle={t('Connected, with intention.', 'مترابطة، بوعي.')}
      />
      {entries.map(e => (
        <Pressable
          key={e.title}
          accessibilityRole="button"
          onPress={() =>
            navigation.navigate(
              e.route ?? 'Module',
              e.module ? { module: e.module } : undefined,
            )
          }
        >
          <Card>
            <View style={styles.row}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: c.soft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <e.icon color={c.primary} size={23} />
              </View>
              <View style={{ flex: 1 }}>
                <Body style={{ fontWeight: '600' }}>{e.title}</Body>
                <Body muted style={{ fontSize: 13, marginTop: 5 }}>
                  {e.sub}
                </Body>
              </View>
              <ChevronRight size={19} color={c.muted} />
            </View>
          </Card>
        </Pressable>
      ))}
    </Page>
  );
}
function TabScreens() {
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const c = useColors(),
    t = useT();
  return (
    <Tabs.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: {
          backgroundColor: c.surface,
          borderTopColor: c.border,
          height: 64 * Math.max(1, Math.min(fontScale, 1.5)) + insets.bottom,
          paddingBottom: insets.bottom,
        },
        tabBarLabelStyle: { fontSize: 11, lineHeight: 16, fontWeight: '500' },
        tabBarItemStyle: { paddingVertical: 4 },
      }}
    >
      <Tabs.Screen
        name="Today"
        component={Today}
        options={{
          title: t('Today', 'اليوم'),
          tabBarIcon: ({ color, size }) => <Home color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="Assistant"
        component={AssistantScreen}
        options={{
          title: t('Assistant', 'المساعد'),
          tabBarIcon: ({ color, size }) => (
            <Sparkles color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="Life"
        options={{
          title: t('Life', 'الحياة'),
          tabBarIcon: ({ color, size }) => <Layers color={color} size={size} />,
        }}
      >
        {p => <Hub {...p} />}
      </Tabs.Screen>
      <Tabs.Screen
        name="Knowledge"
        options={{
          title: t('Knowledge', 'المعرفة'),
          tabBarIcon: ({ color, size }) => (
            <BookOpen color={color} size={size} />
          ),
        }}
      >
        {p => <Hub {...p} knowledge />}
      </Tabs.Screen>
      <Tabs.Screen
        name="Settings"
        component={SettingsScreen}
        options={{
          title: t('Settings', 'الإعدادات'),
          tabBarIcon: ({ color, size }) => (
            <SettingsIcon color={color} size={size} />
          ),
        }}
      />
    </Tabs.Navigator>
  );
}
function Root() {
  const state = useApp(),
    c = useColors(),
    cache = useQueryClient(),
    [shared, setShared] = useState<any>(null);
  useEffect(() => { cache.invalidateQueries(); }, [state.pending]);
  useEffect(() => {
    (async () => {
      try {
        const session = await Native.getSession();
        const settings = await cached('/settings');
        state.set({
          session: session ? JSON.parse(session) : null,
          language: settings?.preferences.language ?? 'en',
          theme: settings?.preferences.theme ?? 'system',
          ready: true,
        });
      } catch {
        state.set({ ready: true });
      }
    })();
  }, []);
  useEffect(() => {
    if (!state.session) return;
    let disposed = false;
    const resume = async () => {
      try {
        await synchronize();
        await refreshGeography();
      } catch {}
      if (!disposed) cache.invalidateQueries();
      try {
        const value = await Native.consumeShare();
        if (value && !disposed) setShared(JSON.parse(value));
      } catch {}
    };
    resume();
    const app = AppState.addEventListener('change', status => {
      if (status === 'active') resume();
    });
    const share = nativeEvents?.addListener('NexusSharedText', (raw: any) =>
      setShared(JSON.parse(raw)),
    );
    return () => {
      disposed = true;
      app.remove();
      share?.remove();
    };
  }, [state.session?.ownerId]);
  if (!state.ready)
    return (
      <View
        style={{ flex: 1, justifyContent: 'center', backgroundColor: c.bg }}
      >
        <ActivityIndicator color={c.primary} />
      </View>
    );
  if (!state.session) return <Login />;
  const theme = c.bg === '#121E20' ? DarkTheme : DefaultTheme;
  return (
    <>
      <StatusBar barStyle={theme.dark ? 'light-content' : 'dark-content'} />
      <NavigationContainer
        theme={{
          ...theme,
          colors: {
            ...theme.colors,
            background: c.bg,
            card: c.surface,
            text: c.text,
            primary: c.primary,
            border: c.border,
          },
        }}
      >
        <Stack.Navigator
          screenOptions={{
            headerTintColor: c.text,
            headerStyle: { backgroundColor: c.surface },
            headerShadowVisible: false,
            headerTitleStyle: { fontSize: 17 },
            contentStyle: { backgroundColor: c.bg },
          }}
        >
          <Stack.Screen
            name="Main"
            component={TabScreens}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="Module"
            component={ModuleScreen as any}
            options={{ title: 'Nexus Life AI' }}
          />
          <Stack.Screen
            name="Prayer"
            component={PrayerScreen}
            options={{ title: 'Prayer' }}
          />
          <Stack.Screen name="Reminders" component={RemindersScreen} />
          <Stack.Screen name="Reports" component={ReportsScreen} />
          <Stack.Screen
            name="Sync"
            component={SyncScreen}
            options={{ title: 'Sync & recovery' }}
          />
        </Stack.Navigator>
      </NavigationContainer>
      {shared && (
        <ImportSheet initial={shared} onClose={() => setShared(null)} />
      )}
    </>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={client}>
        <Root />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
