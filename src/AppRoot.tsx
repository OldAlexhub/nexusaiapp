import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  AppState,
  StatusBar,
  useWindowDimensions,
  Linking,
} from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  NavigationContainer,
  DefaultTheme,
  DarkTheme,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  Sparkles,
  Home,
  Bookmark,
  Settings,
  Mic,
  MicOff,
  ArrowUpRight,
} from 'lucide-react-native';
import { DateTime } from 'luxon';
import { Native, nativeEvents, cached, saveCache } from './native';
import { useApp } from './state';
import {
  read,
  synchronize,
  refreshGeography,
  reconnectPersonal,
} from './services';
import { prayerDay } from '../shared/core/prayer';
import {
  Page,
  Heading,
  Card,
  Body,
  Title,
  Button,
  ErrorBox,
  useColors,
  useT,
} from './ui';
import { CompanionScreen } from './CompanionScreen';
import { SavedScreen, SavedDetailScreen, MeetingImportScreen } from './Saved';
import { PrayerScreen } from './Prayer';
import { DuaaCard, WorshipScreen } from './Worship';
import { SettingsScreen, SyncScreen } from './Settings';
import { RemindersScreen } from './Reminders';
import { ReportsScreen } from './Reports';
import { LearningScreen, ReviewScreen } from './Learning';
import { ReadyForYou } from './ReadyForYou';
import { QuranScreen } from './Quran';
import { RecorderScreen } from './RecorderScreen';
import { MomentsScreen } from './Moments';
import { resumeCompanion, sendCompanion, useCompanion } from './companion';
import { ensureRecorder, refreshRecorder, useRecorder, duration } from './recorder';
import { refreshAutopilot } from './autopilot';
import { AutopilotScreen } from './AutopilotScreen';
import {
  queueMeeting,
  pendingMeetings,
  processMeetingInbox,
} from './meetingInbox';
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30000 } },
});
const Tabs = createBottomTabNavigator(),
  Stack = createNativeStackNavigator();
const navigation = createNavigationContainerRef<any>();

function PersonalConnection() {
  const c = useColors(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function connect() {
    setBusy(true);
    setError('');
    try {
      await reconnectPersonal();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void connect();
  }, []);
  return (
    <Page>
      <View style={{ paddingTop: 52, marginBottom: 24 }}>
        <Mic size={40} color={c.primary} />
      </View>
      <Heading
        title={'Your life.\nA little lighter.'}
        subtitle="Your always-on companion for your phone and watch."
      />
      <Card>
        <Title>{busy ? 'Opening your space…' : 'Your Nexus space'}</Title>
        <Body muted>
          Your phone connects to your personal Nexus automatically.
        </Body>
      </Card>
      <ErrorBox error={error} />
      <Button title="Connect my space" busy={busy} onPress={connect} />
      {error ? (
        <Body muted style={{ marginTop: 18 }}>
          If this is a reinstalled app, open a fresh phone pairing link from
          your Nexus dashboard. Your saved information and Nexus connection
          remain separate.
        </Body>
      ) : null}
    </Page>
  );
}
function TodayScreen({ navigation: nav }: any) {
  const c = useColors(),
    t = useT(),
    cache = useQueryClient(),
    [now, setNow] = useState(Date.now());
  const today = useQuery({
      queryKey: ['today'],
      queryFn: () => read('/today'),
    }),
    settings = useQuery({
      queryKey: ['settings'],
      queryFn: () => read('/settings'),
    }),
    meetings = useQuery({
      queryKey: ['meeting-activity'],
      queryFn: () => read('/meetings/activity'),
    });
  const revision = useCompanion(s => s.revision);
  useEffect(() => {
    cache.invalidateQueries();
  }, [revision, cache]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  let next: any = null;
  const prayer = settings.data?.prayer;
  if (prayer)
    try {
      const day = DateTime.fromMillis(now).setZone(prayer.timezone);
      next = [
        ...prayerDay(prayer, day.toISODate()!).prayers,
        ...prayerDay(prayer, day.plus({ days: 1 }).toISODate()!).prayers,
      ].find(p => p.name !== 'sunrise' && p.at && Date.parse(p.at) > now);
    } catch {}
  const minutes = next?.at
    ? Math.max(0, Math.ceil((Date.parse(next.at) - now) / 60000))
    : 0;
  async function refresh() {
    await synchronize().catch(() => {});
    await refreshGeography().catch(() => {});
    cache.invalidateQueries();
  }
  return (
    <Page onRefresh={refresh} refresh={today.isRefetching}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 8,
        }}
      >
        <Text style={{ fontSize: 12, color: c.muted, letterSpacing: 1 }}>
          {DateTime.now()
            .setZone(
              prayer?.timezone ??
                settings.data?.preferences.timezone ??
                'local',
            )
            .toFormat('EEEE, d LLLL')
            .toLocaleUpperCase()}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Settings', 'الإعدادات')}
          onPress={() => nav.navigate('Settings')}
          style={{ padding: 12 }}
        >
          <Settings size={20} color={c.muted} />
        </Pressable>
      </View>
      <Heading
        title={t('Room for what matters.', 'مساحة لما يهمك.')}
        subtitle={t('A calm view of your day.', 'نظرة هادئة على يومك.')}
      />
      <RecorderCard onOpen={() => nav.navigate('Recorder')} />
      <Pressable
        accessibilityRole="button"
        onPress={() => nav.navigate('Prayer')}
      >
        <Card style={{ backgroundColor: c.soft, borderColor: c.soft }}>
          <Body muted>{t('NEXT PRAYER', 'الصلاة القادمة')}</Body>
          {next ? (
            <>
              <Text
                style={{
                  fontSize: 30,
                  lineHeight: 40,
                  fontWeight: '600',
                  color: c.text,
                  marginTop: 8,
                  textTransform: 'capitalize',
                }}
              >
                {next.name}{' '}
                <Text style={{ fontSize: 22 }}>
                  {DateTime.fromISO(next.at)
                    .setZone(prayer.timezone)
                    .toFormat('h:mm a')}
                </Text>
              </Text>
              <Body muted style={{ marginTop: 5 }}>
                {minutes >= 60
                  ? `${Math.floor(minutes / 60)}h ${minutes % 60}m`
                  : `${minutes}m`}{' '}
                · {prayer.locationLabel || prayer.timezone}
              </Body>
            </>
          ) : (
            <>
              <Title>
                {t('Prayer, wherever you are', 'الصلاة، أينما كنت')}
              </Title>
              <Body muted>
                {t(
                  'Set your location once; travel updates follow your preferences.',
                  'حدد موقعك مرة واحدة؛ تتبع تحديثات السفر تفضيلاتك.',
                )}
              </Body>
            </>
          )}
        </Card>
      </Pressable>
      <View style={{ marginTop: 8, marginBottom: 14 }}>
        <Title>{t('Keep these in view', 'تذكر اليوم')}</Title>
      </View>
      {(today.data?.priorities ?? []).slice(0, 3).map((r: any) => (
        <Pressable
          key={r.id}
          onPress={() => nav.navigate('SavedDetail', { id: r.id })}
        >
          <Card>
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
            >
              <View style={{ flex: 1 }}>
                <Body>{r.title}</Body>
                {r.due_at ? (
                  <Body muted style={{ fontSize: 12, marginTop: 5 }}>
                    {DateTime.fromISO(r.due_at)
                      .setZone(prayer?.timezone ?? 'local')
                      .toLocaleString(DateTime.DATETIME_MED)}
                  </Body>
                ) : null}
              </View>
              <ArrowUpRight size={18} color={c.primary} />
            </View>
          </Card>
        </Pressable>
      ))}
      {!today.data?.priorities?.length && (
        <Card>
          <Body muted>
            {t(
              'Nothing pressing in your saved commitments. Tell Nexus what you want to make time for.',
              'لا توجد التزامات عاجلة محفوظة. أخبر Nexus بما تريد تخصيص وقت له.',
            )}
          </Body>
        </Card>
      )}
      {(today.data?.upcoming ?? []).slice(0, 3).map((r: any) => (
        <Pressable
          key={r.id}
          onPress={() => nav.navigate('SavedDetail', { id: r.id })}
        >
          <Card>
            <Body muted style={{ fontSize: 12 }}>
              {DateTime.fromISO(r.event_at)
                .setZone(prayer?.timezone ?? 'local')
                .toLocaleString(DateTime.DATETIME_MED)}
            </Body>
            <Title>{r.title}</Title>
          </Card>
        </Pressable>
      ))}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Text style={{ fontSize: 36, fontWeight: '600', color: c.primary }}>
            {meetings.data?.count ?? '—'}
          </Text>
          <View style={{ flex: 1 }}>
            <Title>{t('Meetings today', 'اجتماعات اليوم')}</Title>
            <Body muted style={{ fontSize: 12 }}>
              {t(
                'From saved meetings with a known date',
                'من الاجتماعات المحفوظة ذات التاريخ المعروف',
              )}
            </Body>
          </View>
        </View>
        {meetings.data?.undated > 0 && (
          <Body muted style={{ fontSize: 12, marginTop: 12 }}>
            {meetings.data.undated}{' '}
            {t(
              'shared meetings still need a date.',
              'اجتماعات مشتركة تحتاج تاريخاً.',
            )}
          </Body>
        )}
        <Button
          title={t('View meetings', 'عرض الاجتماعات')}
          secondary
          onPress={() => nav.navigate('Saved')}
        />
      </Card>
      <DuaaCard onOpen={() => nav.navigate('Worship')} />
      <Button title={t('Moments & follow-ups', 'اللحظات والمتابعات')} secondary onPress={() => nav.navigate('Moments')} />
      <ReadyForYou navigation={nav} />
      <Button
        title={t(
          'Help me plan the rest of today',
          'ساعدني في تخطيط بقية اليوم',
        )}
        onPress={async () => {
          await sendCompanion(
            t(
              'Help me plan the rest of today around my commitments, prayer and time for family.',
              'ساعدني في تخطيط بقية اليوم حول التزاماتي والصلاة ووقت العائلة.',
            ),
          );
          nav.navigate('Companion');
        }}
      />
      <ErrorBox error={today.error || meetings.error} />
    </Page>
  );
}
/** Compact always-on recorder status; opens the Recorder. */
export function RecorderCard({ onOpen }: { onOpen: () => void }) {
  const c = useColors(),
    t = useT(),
    status = useRecorder(s => s.status);
  useEffect(() => {
    void refreshRecorder().catch(() => {});
    const timer = setInterval(() => void refreshRecorder().catch(() => {}), 15000);
    return () => clearInterval(timer);
  }, []);
  const config = status?.config;
  const paused = (config?.pausedUntil ?? 0) > Date.now();
  const on = !!config?.enabled && !!status?.running && !paused;
  const title = !config?.enabled
    ? t('Recorder is off', 'المسجل متوقف')
    : paused
      ? t('Recorder paused', 'المسجل متوقف مؤقتًا')
      : status?.running
        ? t('Listening', 'يستمع')
        : t('Tap to resume recording', 'المس لاستئناف التسجيل');
  return (
    <Pressable accessibilityRole="button" onPress={onOpen}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {on ? <Mic size={22} color={c.primary} /> : <MicOff size={22} color={c.muted} />}
          <View style={{ flex: 1 }}>
            <Title>{title}</Title>
            {status?.queue ? (
              <Body muted style={{ fontSize: 12 }}>
                {duration(status.queue.todayMs)} {t('today', 'اليوم')} · {duration(status.queue.todaySpeechMs)}{' '}
                {t('speech', 'كلام')}
                {status.watch?.recording ? ` · ${t('watch listening', 'الساعة تستمع')}` : ''}
              </Body>
            ) : null}
          </View>
          <ArrowUpRight size={18} color={c.primary} />
        </View>
      </Card>
    </Pressable>
  );
}
function TabScreens() {
  const insets = useSafeAreaInsets(),
    { fontScale } = useWindowDimensions(),
    c = useColors(),
    t = useT();
  return (
    <Tabs.Navigator
      initialRouteName="Companion"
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
        tabBarLabelStyle: { fontSize: 12, lineHeight: 18, fontWeight: '600' },
        tabBarItemStyle: { paddingVertical: 5 },
      }}
    >
      <Tabs.Screen
        name="Companion"
        component={CompanionScreen}
        options={{
          title: t('Companion', 'رفيقك'),
          tabBarIcon: ({ color, size }) => (
            <Sparkles color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="Today"
        component={TodayScreen}
        options={{
          title: t('Today', 'اليوم'),
          tabBarIcon: ({ color, size }) => <Home color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="Saved"
        component={SavedScreen}
        options={{
          title: t('Saved', 'المحفوظات'),
          tabBarIcon: ({ color, size }) => (
            <Bookmark color={color} size={size} />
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
    [share, setShare] = useState<any>(null),
    [linkError, setLinkError] = useState('');
  async function pair(url: string | null | undefined) {
    if (!url?.startsWith('nexuslife://pair?')) return;
    try {
      const token = /[?&]token=([a-f0-9]{64})(?:&|$)/.exec(url)?.[1];
      if (!token) throw new Error('This phone pairing link is invalid.');
      const session = JSON.parse(await Native.connectPersonal(token));
      state.set({ session });
      setLinkError('');
    } catch (e: any) {
      setLinkError(e.message);
    }
  }
  useEffect(() => {
    void (async () => {
      try {
        const [session, settings, pending] = await Promise.all([
          Native.getSession(),
          cached<any>('/settings'),
          pendingMeetings(),
        ]);
        state.set({
          session: session ? JSON.parse(session) : null,
          language: settings?.preferences.language ?? 'en',
          theme: settings?.preferences.theme ?? 'system',
          ready: true,
        });
        if (
          pending.length &&
          settings?.preferences?.autoOrganizeImports === false
        )
          setShare(pending[0]);
        if (session) void reconnectPersonal().catch(() => {});
      } catch {
        state.set({ ready: true });
      }
      await pair(await Linking.getInitialURL());
    })();
    const links = Linking.addEventListener('url', e => {
      void pair(e.url);
    });
    return () => links.remove();
  }, []);
  useEffect(() => {
    if (!state.session) return;
    let disposed = false;
    async function accept(raw: string) {
      try {
        const value = await queueMeeting(JSON.parse(raw));
        const settings = await cached<any>('/settings');
        if (settings?.preferences?.autoOrganizeImports === false) {
          if (!disposed) setShare(value);
        } else {
          await processMeetingInbox();
          if (!disposed) cache.invalidateQueries();
          await resumeCompanion();
        }
      } catch (e: any) {
        useCompanion.setState({ error: e.message });
      }
    }
    const resume = async () => {
      void ensureRecorder().catch(() => {});
      await synchronize().catch(() => {});
      await refreshGeography().catch(() => {});
      await refreshAutopilot().catch(() => {});
      if (!disposed) cache.invalidateQueries();
      const raw = await Native.consumeShare().catch(() => null);
      if (raw) await accept(raw);
      await processMeetingInbox().catch(() => {});
      await resumeCompanion();
    };
    void resume();
    const app = AppState.addEventListener('change', status => {
      if (status === 'active') void resume();
    });
    const shared = nativeEvents?.addListener('NexusSharedText', (raw: any) => {
      void accept(String(raw));
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') {
        void processMeetingInbox()
          .catch(() => {})
          .then(() => resumeCompanion());
      }
    }, 5000);
    return () => {
      disposed = true;
      app.remove();
      shared?.remove();
      clearInterval(timer);
    };
  }, [state.session?.ownerId]);
  useEffect(() => {
    if (share && state.session && navigation.isReady()) {
      navigation.navigate('MeetingImport', { shared: share });
      setShare(null);
    }
  }, [share, state.session]);
  if (!state.ready)
    return (
      <View
        style={{ flex: 1, justifyContent: 'center', backgroundColor: c.bg }}
      >
        <ActivityIndicator color={c.primary} />
      </View>
    );
  if (!state.session)
    return (
      <>
        <PersonalConnection />
        {linkError ? (
          <View style={{ padding: 16, backgroundColor: c.bg }}>
            <ErrorBox error={linkError} />
          </View>
        ) : null}
      </>
    );
  const theme = c.bg === '#121E20' ? DarkTheme : DefaultTheme;
  return (
    <>
      <StatusBar barStyle={theme.dark ? 'light-content' : 'dark-content'} />
      <NavigationContainer
        ref={navigation}
        onReady={() => {
          if (share) {
            navigation.navigate('MeetingImport', { shared: share });
            setShare(null);
          }
        }}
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
            name="SavedDetail"
            component={SavedDetailScreen}
            options={{ title: 'Saved for you' }}
          />
          <Stack.Screen
            name="MeetingImport"
            component={MeetingImportScreen}
            options={{ title: 'Import a transcript' }}
          />
          <Stack.Screen name="Prayer" component={PrayerScreen} />
          <Stack.Screen
            name="Worship"
            component={WorshipScreen}
            options={{ title: 'Duaa & dhikr' }}
          />
          <Stack.Screen name="Settings" component={SettingsScreen} />
          <Stack.Screen name="Recorder" component={RecorderScreen} />
          <Stack.Screen name="Autopilot" component={AutopilotScreen} />
          <Stack.Screen name="Moments" component={MomentsScreen} />
          <Stack.Screen
            name="Sync"
            component={SyncScreen}
            options={{ title: 'Sync & recovery' }}
          />
          <Stack.Screen name="Reminders" component={RemindersScreen} />
          <Stack.Screen name="Reports" component={ReportsScreen} />
          <Stack.Screen name="Learning" component={LearningScreen} />
          <Stack.Screen name="Review" component={ReviewScreen} />
          <Stack.Screen name="Quran" component={QuranScreen} />
        </Stack.Navigator>
      </NavigationContainer>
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
