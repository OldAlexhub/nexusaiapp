import {SearchScreen} from './SearchScreen';
import {AgendaScreen} from './AgendaScreen';
import {PlaybackBar} from './PlaybackBar';
import {onPrivacyChange} from './privacyCache';
import {GoalsScreen} from './GoalsScreen';
import {MemoryDetailScreen} from './MemoryWorkbench';
import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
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
import {
  createBottomTabNavigator,
  BottomTabBar,
} from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from '@tanstack/react-query';
import {
  Sparkles,
  Home,
  Bookmark,
  Mic,
  Sun,
  AudioLines,
  Brain,
  ChartNoAxesCombined,
} from 'lucide-react-native';
import { Native, nativeEvents, cached } from './native';
import { useApp } from './state';
import { synchronize, reconnectPersonal } from './services';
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
import { AskScreen } from './AskScreen';
import { SavedScreen, SavedDetailScreen, MeetingImportScreen } from './Saved';

import { SyncScreen } from './Settings';
import { FocusSettings } from './FocusSettings';
import { processAI } from './inference';
import {syncDeviceIntelligence} from './deviceIntelligence';
import { RemindersScreen } from './Reminders';
import { ReportsScreen } from './Reports';

import { RecorderScreen } from './RecorderScreen';
import { freshenCompanion, resumeCompanion, useCompanion } from './companion';
import { ensureRecorder, refreshRecorder, subscribeRecorder } from './recorder';
import {
  TodayScreen,
  ConversationsScreen,
  ConversationDetailScreen,
  MemoryScreen,
  InsightsScreen,
  ActivityScreen,
} from './NexusScreens';
import { RecordingDock } from './RecordingDock';

import {
  queueMeeting,
  pendingMeetings,
  processMeetingInbox,
} from './meetingInbox';
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30000 } },
});
onPrivacyChange(()=>{void client.resetQueries();});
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
        title={'Listen. Understand.\nRemember. Act.'}
        subtitle="Your conversations. Your private memory."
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
export function TabScreens() {
  const insets = useSafeAreaInsets(),
    { fontScale } = useWindowDimensions(),
    c = useColors(),
    t = useT(),
    ar = useApp(s => s.language).startsWith('ar');
  return (
    <Tabs.Navigator
      initialRouteName="Today"
      tabBar={props => (
        <>
          <RecordingDock onOpen={() => props.navigation.navigate('Recorder')} />
          <BottomTabBar {...props} />
        </>
      )}
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: c.primary,
        tabBarActiveBackgroundColor: c.soft,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: {
          direction: ar ? 'rtl' : 'ltr',
          backgroundColor: c.surface,
          borderTopColor: c.border,
          height: 64 * Math.max(1, Math.min(fontScale, 1.5)) + insets.bottom,
          paddingBottom: insets.bottom,
        },
        tabBarLabel:({color,children})=><Text adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.1} numberOfLines={1} ellipsizeMode="tail" style={{color,fontSize:10,fontWeight:'600',textAlign:'center',maxWidth:'100%',overflow:'hidden'}}>{children}</Text>,
        tabBarLabelStyle: { fontSize: 10, lineHeight: 18, fontWeight: '600' },
        tabBarItemStyle: {
          paddingVertical: 5,
          marginHorizontal: 1,
          marginTop: 4,
          borderRadius: 16,
          overflow: 'hidden',
        },
      }}
    >
      <Tabs.Screen
        name="Today"
        component={TodayScreen}
        options={{
          title: t('Today', 'اليوم'),
          tabBarIcon: ({ color, size }) => <Sun color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="Conversations"
        component={ConversationsScreen}
        options={{
          title: t('Conversations', 'المحادثات'),
          tabBarIcon: ({ color, size }) => (
            <AudioLines color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="Companion"
        component={AskScreen}
        options={{
          title: t('Ask', 'اسأل'),
          tabBarIcon: ({ color, size }) => (
            <Sparkles color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="Memory"
        component={MemoryScreen}
        options={{
          title: t('Memory', 'الذاكرة'),
          tabBarIcon: ({ color, size }) => <Brain color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="Insights"
        component={InsightsScreen}
        options={{
          title: t('Insights', 'الرؤى'),
          tabBarIcon: ({ color, size }) => (
            <ChartNoAxesCombined color={color} size={size} />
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
    [rootPage,setRootPage]=useState('Main'),
    [linkError, setLinkError] = useState('');
  const setApp = useApp(s => s.set);
  const ownerId = state.session?.ownerId;
  const pair = useCallback(
    async (url: string | null | undefined) => {
      if (!url?.startsWith('nexuslife://pair?')) return;
      try {
        const token = /[?&]token=([a-f0-9]{64})(?:&|$)/.exec(url)?.[1];
        if (!token) throw new Error('This phone pairing link is invalid.');
        const session = JSON.parse(await Native.connectPersonal(token));
        setApp({ session });
        setLinkError('');
      } catch (e: any) {
        setLinkError(e.message);
      }
    },
    [setApp],
  );
  useEffect(() => {
    void (async () => {
      try {
        const [session, settings, pending] = await Promise.all([
          Native.getSession(),
          cached<any>('/settings'),
          pendingMeetings(),
        ]);
        setApp({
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
        setApp({ ready: true });
      }
      await pair(await Linking.getInitialURL());
    })();
    const links = Linking.addEventListener('url', e => {
      void pair(e.url);
    });
    return () => links.remove();
  }, [pair, setApp]);
  useEffect(() => {
    if (!ownerId) return;
    let disposed = false;
    const unsubscribeRecorder = subscribeRecorder();
    void refreshRecorder().catch(() => {});
    const recorderTimer = setInterval(() => {
      if (AppState.currentState === 'active')
        void refreshRecorder().catch(() => {});
    }, 5000);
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

      if (!disposed) cache.invalidateQueries();
      const raw = await Native.consumeShare().catch(() => null);
      if (raw) await accept(raw);
      await processMeetingInbox().catch(() => {});
      freshenCompanion();
      await resumeCompanion();
      void syncDeviceIntelligence().catch(()=>{});
      void processAI();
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
          .then(async () => {
            await resumeCompanion();
            void syncDeviceIntelligence().catch(()=>{});
            void processAI();
          });
      }
    }, 5000);
    return () => {
      disposed = true;
      unsubscribeRecorder();
      clearInterval(recorderTimer);
      app.remove();
      shared?.remove();
      clearInterval(timer);
    };
  }, [ownerId, cache]);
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
  const theme = c.bg === '#101114' ? DarkTheme : DefaultTheme;
  return (
    <>
      <StatusBar barStyle={theme.dark ? 'light-content' : 'dark-content'} />
      <NavigationContainer
        linking={{prefixes:['nexuslife://widget'],config:{screens:{Main:{screens:{Today:'today',Conversations:'conversations',Companion:'ask',Memory:'memory',Insights:'insights'}},Recorder:'record',Agenda:'agenda',Settings:'settings'}}}}
        direction={state.language.startsWith('ar') ? 'rtl' : 'ltr'}
        ref={navigation}
        onStateChange={s=>setRootPage(s?.routes[s.index??0]?.name??'Main')}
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
        <View style={{flex:1}}><Stack.Navigator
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
          <Stack.Screen
            name="Saved"
            component={SavedScreen}
            options={{ title: 'Saved records' }}
          />
          <Stack.Screen
            name="Recorder"
            component={RecorderScreen}
            options={{ title: 'Recording & devices' }}
          />
          <Stack.Screen
            name="ConversationDetail"
            component={ConversationDetailScreen}
            options={{ title: 'Conversation' }}
          />
          <Stack.Screen
            name="Activity"
            component={ActivityScreen}
            options={{ title: 'Processing activity' }}
          />
          <Stack.Screen name="Goals" component={GoalsScreen} options={{title: "Projects & goals"}} />
          <Stack.Screen name="MemoryDetail" component={MemoryDetailScreen} options={{title: "Memory"}} />
          <Stack.Screen name="Settings" component={FocusSettings} />

          <Stack.Screen name="Search" component={SearchScreen} />
          <Stack.Screen name="Agenda" component={AgendaScreen} />
          <Stack.Screen
            name="Sync"
            component={SyncScreen}
            options={{ title: 'Sync & recovery' }}
          />
          <Stack.Screen name="Reminders" component={RemindersScreen} />
          <Stack.Screen name="Reports" component={ReportsScreen} />
        </Stack.Navigator>
        <PlaybackBar/>
        {rootPage!=='Main'&&rootPage!=='Recorder'&&<RecordingDock onOpen={()=>navigation.navigate('Recorder')}/>}
        </View>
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
