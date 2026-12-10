import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  KeyboardAvoidingView,
  ActivityIndicator,
  Alert,
  Share,
  Linking,
  Modal,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Sparkles,
  Send,
  Settings,
  Mic,
  ArrowUpRight,
  Check,
  AudioLines,
  MessageSquarePlus,
  MessagesSquare,
  X,
} from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Native } from './native';
import {
  useCompanion,
  sendCompanion,
  retryCompanion,
  undoCompanion,
  resumeCompanion,
  newCompanionThread,
  openCompanionThread,
  archiveCompanionThread,
  refreshThreads,
  type CompanionRun,
} from './companion';
import { useApp } from './state';
import { Body, Button, useColors, useT } from './ui';
import { Reading } from './Reading';
import { Speech } from './Speech';
import { RecorderControl } from './RecorderControl';

export function CompanionScreen({ navigation }: any) {
  const c = useColors(),
    t = useT(),
    state = useCompanion(),
    cache = useQueryClient(),
    offline = useApp(s => s.offline);
  const list = useRef<FlatList>(null),
    [voice, setVoice] = useState(false),
    [chats, setChats] = useState(false),
    atBottom = useRef(true);
  useEffect(() => {
    cache.invalidateQueries();
  }, [state.revision, cache]);
  async function send(text = state.draft) {
    try {
      atBottom.current = true;
      await sendCompanion(text, state.sourceId);
    } catch (e: any) {
      Alert.alert('Nexus', e.message);
    }
  }
  async function dictate() {
    setVoice(true);
    try {
      const text = await Native.dictate(useApp.getState().language);
      if (text) useCompanion.setState({ draft: text });
    } catch (e: any) {
      Alert.alert(t('Voice', 'الصوت'), e.message);
    } finally {
      setVoice(false);
    }
  }
  const iconButton = (
    label: string,
    action: () => void,
    icon: React.ReactNode,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={action}
      style={{
        minWidth: 46,
        minHeight: 46,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 16,
      }}
    >
      {icon}
    </Pressable>
  );
  function renderRun({ item: r }: { item: CompanionRun }) {
    const active = state.activeId === r.id || ['queued', 'processing', 'waiting'].includes(r.status),
      done = r.status === 'completed' || r.status === 'undone';
    return (
      <View style={{ marginBottom: 24 }}>
        <View
          style={{
            alignSelf: 'flex-end',
            backgroundColor: c.soft,
            borderRadius: 20,
            borderBottomRightRadius: 6,
            padding: 16,
            maxWidth: '94%',
            marginBottom: 18,
          }}
        >
          <Body>{r.prompt}</Body>
        </View>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            marginBottom: 12,
          }}
        >
          <Sparkles size={17} color={c.primary} />
          <Text style={{ color: c.primary, fontWeight: '700', fontSize: 13 }}>
            {done ? 'Nexus · mylife' : t('Nexus is with you', 'Nexus معك')}
          </Text>
        </View>
        {r.result?.understood ? (
          <Body muted style={{ fontSize: 13, marginBottom: 12 }}>
            {r.result.understood}
          </Body>
        ) : null}
        {done ? (
          <Reading text={r.response} citations={r.result?.citations} />
        ) : active && state.partial ? (
          <Reading text={state.partial} />
        ) : (
          <Body muted>{r.error || r.phase}</Body>
        )}
        {active ? (
          <View
            accessibilityLiveRegion="polite"
            style={{
              flexDirection: 'row',
              gap: 9,
              alignItems: 'center',
              paddingVertical: 16,
            }}
          >
            <ActivityIndicator size="small" color={c.primary} />
            <Body muted style={{ fontSize: 13, flex: 1 }}>
              {r.phase || state.phase}
            </Body>
          </View>
        ) : null}
        {!!r.result?.changes?.length && r.status === 'completed' && (
          <View
            style={{
              marginTop: 16,
              padding: 14,
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: c.border,
              borderRadius: 18,
              gap: 2,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                marginBottom: 5,
              }}
            >
              <Check size={15} color={c.primary} />
              <Text
                style={{ color: c.primary, fontWeight: '600', fontSize: 12 }}
              >
                {t('SAVED FOR YOU', 'تم الحفظ لك')}
              </Text>
            </View>
            {r.result.changes.map((v: any) => (
              <Pressable
                key={v.id}
                onPress={() => navigation.navigate('SavedDetail', { id: v.id })}
                accessibilityRole="button"
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingVertical: 10,
                }}
              >
                <Text
                  style={{
                    fontSize: 15,
                    lineHeight: 22,
                    color: c.text,
                    flex: 1,
                  }}
                >
                  {v.title}
                </Text>
                <ArrowUpRight size={16} color={c.muted} />
              </Pressable>
            ))}
          </View>
        )}
        {r.result?.nextStep && r.status === 'completed' ? (
          <Body muted style={{ marginTop: 14, fontSize: 14 }}>
            {r.result.nextStep}
          </Body>
        ) : null}
        {r.status === 'completed' &&
          r.result?.effects?.map((effect: any) => (
            <Button
              key={effect.id}
              secondary
              title={effect.title}
              onPress={() =>
                navigation.navigate(
                  effect.type === 'reminder' ? 'Reminders' : 'Reports',
                  { id: effect.id },
                )
              }
            />
          ))}
        {done && !!r.response && <Speech text={r.response} />}
        {r.result?.webSearched && (
          <Body muted style={{ fontSize: 12, marginTop: 12 }}>
            {t('Web research completed', 'اكتمل البحث على الإنترنت')}
          </Body>
        )}
        {!!r.result?.citations?.length && (
          <View style={{ gap: 8, marginTop: 10 }}>
            {r.result.citations
              .filter(
                (v: any, i: number, a: any[]) =>
                  a.findIndex(x => x.url === v.url) === i,
              )
              .map((v: any) => (
                <Text
                  key={v.url}
                  accessibilityRole="link"
                  onPress={() =>
                    /^https?:\/\//.test(v.url) &&
                    Linking.openURL(v.url).catch(() => {})
                  }
                  style={{
                    color: c.primary,
                    fontSize: 13,
                    textDecorationLine: 'underline',
                    lineHeight: 21,
                  }}
                >
                  {v.title || v.url}
                </Text>
              ))}
          </View>
        )}
        {r.status === 'undone' && (
          <Body muted style={{ marginTop: 12 }}>
            {t(
              'Saved changes undone. This conversation is retained.',
              'تم التراجع عن التغييرات مع الاحتفاظ بالمحادثة.',
            )}
          </Body>
        )}
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 12,
            marginTop: 12,
          }}
        >
          {done && (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                Share.share({ message: r.response }).catch(() => {})
              }
              style={{ paddingVertical: 10 }}
            >
              <Text style={{ color: c.muted, fontSize: 13 }}>
                {t('Share', 'مشاركة')}
              </Text>
            </Pressable>
          )}
          {r.status === 'completed' &&
            (!!r.result?.changes?.length || !!r.result?.effects?.length) && (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  undoCompanion(r).catch(e => Alert.alert('Undo', e.message))
                }
                style={{ padding: 10 }}
              >
                <Text style={{ color: c.muted, fontSize: 13 }}>
                  {t('Undo saved changes', 'تراجع عن الحفظ')}
                </Text>
              </Pressable>
            )}
          {!done && !active && r.status === 'failed' && (
            <Button
              title={t('Continue this request', 'متابعة الطلب')}
              secondary
              disabled={state.busy}
              onPress={() =>
                retryCompanion(r).catch(e => Alert.alert('Nexus', e.message))
              }
            />
          )}
        </View>
      </View>
    );
  }
  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={{ flex: 1, backgroundColor: c.bg }}
    >
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View
          style={{
            width: '100%',
            maxWidth: 760,
            alignSelf: 'center',
            paddingHorizontal: 20,
            paddingTop: 10,
            paddingBottom: 14,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <View
            style={{
              width: 42,
              height: 42,
              borderRadius: 14,
              backgroundColor: c.soft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AudioLines size={23} color={c.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              style={{
                fontSize: 22,
                fontWeight: '700',
                letterSpacing: -0.5,
                color: c.text,
              }}
            >
              Nexus
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 12, color: c.muted, marginTop: 2 }}>
              {state.threadsSupported
                ? state.threadTitle || t('New chat', 'محادثة جديدة')
                : t('Your life, connected.', 'حياتك، مترابطة.')}
            </Text>
          </View>
          {state.threadsSupported &&
            iconButton(
              t('Your chats', 'محادثاتك'),
              () => {
                setChats(true);
                void refreshThreads();
              },
              <MessagesSquare size={21} color={c.muted} />,
            )}
          {state.threadsSupported &&
            iconButton(
              t('New chat', 'محادثة جديدة'),
              () => {
                atBottom.current = true;
                void newCompanionThread();
              },
              <MessageSquarePlus size={21} color={c.primary} />,
            )}
          {iconButton(
            t('Settings', 'الإعدادات'),
            () => navigation.navigate('Settings'),
            <Settings size={21} color={c.muted} />,
          )}
        </View>
        <RecorderControl compact onOpen={() => navigation.navigate('Recorder')} />
        <Modal visible={chats} animationType="slide" transparent onRequestClose={() => setChats(false)}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' }}>
            <View style={{ backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '80%', paddingBottom: 24 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', padding: 20, paddingBottom: 8 }}>
                <Text style={{ flex: 1, fontSize: 20, fontWeight: '700', color: c.text }}>{t('Your chats', 'محادثاتك')}</Text>
                {iconButton(t('Close', 'إغلاق'), () => setChats(false), <X size={21} color={c.muted} />)}
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setChats(false);
                  atBottom.current = true;
                  void newCompanionThread();
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 20, marginBottom: 8, padding: 14, borderRadius: 16, backgroundColor: c.soft }}
              >
                <MessageSquarePlus size={19} color={c.primary} />
                <Text style={{ color: c.primary, fontWeight: '600', fontSize: 15 }}>{t('Start a new chat', 'ابدأ محادثة جديدة')}</Text>
              </Pressable>
              <ScrollView contentContainerStyle={{ paddingHorizontal: 20 }}>
                {state.threads.map(th => (
                  <Pressable
                    key={th.id}
                    accessibilityRole="button"
                    accessibilityHint={t('Long press to archive', 'اضغط مطولاً للأرشفة')}
                    onPress={() => {
                      setChats(false);
                      atBottom.current = true;
                      void openCompanionThread(th.id);
                    }}
                    onLongPress={() =>
                      Alert.alert(th.title, t('Archive this chat? You can restore it from the web dashboard.', 'أرشفة هذه المحادثة؟ يمكنك استعادتها من لوحة التحكم.'), [
                        { text: t('Cancel', 'إلغاء'), style: 'cancel' },
                        { text: t('Archive', 'أرشفة'), style: 'destructive', onPress: () => archiveCompanionThread(th.id).catch(e => Alert.alert('Nexus', e.message)) },
                      ])
                    }
                    style={{ paddingVertical: 13, borderBottomWidth: 1, borderColor: c.border, backgroundColor: th.id === state.threadId ? c.soft : undefined, paddingHorizontal: 8, borderRadius: 10 }}
                  >
                    <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: c.text }}>{th.title}</Text>
                    <Text style={{ fontSize: 12, color: c.muted, marginTop: 3 }}>
                      {new Date(th.updated_at).toLocaleString()} · {th.messages} {t('messages', 'رسائل')}
                      {th.last_status && ['queued', 'processing'].includes(th.last_status) ? ` · ${t('waiting', 'بانتظار الرد')}` : ''}
                    </Text>
                  </Pressable>
                ))}
                {!state.threads.length && <Body muted>{t('No earlier chats yet.', 'لا توجد محادثات سابقة بعد.')}</Body>}
              </ScrollView>
            </View>
          </View>
        </Modal>
        <FlatList
          ref={list}
          data={state.items}
          keyExtractor={r => r.id}
          renderItem={renderRun}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: 20,
            paddingTop: 8,
            paddingBottom: 12,
            maxWidth: 760,
            width: '100%',
            alignSelf: 'center',
            flexGrow: 1,
          }}
          onScroll={({ nativeEvent: e }) => {
            atBottom.current =
              e.contentOffset.y + e.layoutMeasurement.height >=
              e.contentSize.height - 90;
          }}
          scrollEventThrottle={100}
          onContentSizeChange={() => {
            if (atBottom.current)
              list.current?.scrollToEnd({ animated: false });
          }}
          ListEmptyComponent={
            <View
              style={{ flex: 1, justifyContent: 'center', paddingVertical: 12 }}
            >
              <Text
                style={{
                  fontSize: 32,
                  lineHeight: 40,
                  fontWeight: '600',
                  letterSpacing: -0.7,
                  color: c.text,
                  marginBottom: 12,
                }}
              >
                {t(
                  'What would make\ntoday a little better?',
                  'كيف نجعل يومك\nأفضل قليلاً؟',
                )}
              </Text>
              <Body muted style={{ marginBottom: 24 }}>
                {t(
                  'Your phone and watch capture the moment. I help you make something of it.',
                  'هاتفك وساعتك يلتقطان اللحظة، وأنا أساعدك على الاستفادة منها.',
                )}
              </Body>
              {[
                [
                  t('Make time for us', 'وقت لنا'),
                  t(
                    'Plan a thoughtful date night for me and my wife. Use what you know about us.',
                    'خطط لأمسية مميزة لي ولزوجتي بناءً على ما تعرفه عنا.',
                  ),
                ],
                [
                  t('Walk in prepared', 'استعد للاجتماع'),
                  t(
                    'Help me prepare for my next meeting: goals, questions and decisions to take, using what was said in earlier conversations.',
                    'ساعدني في التحضير لاجتماعي القادم: الأهداف والأسئلة والقرارات، مستفيدًا مما قيل في محادثات سابقة.',
                  ),
                ],
                [
                  t('Learn something that matters', 'تعلم شيئاً يهمك'),
                  t(
                    'Help me choose the next useful lesson from my notes and learning goals.',
                    'ساعدني في اختيار الدرس المفيد التالي بناءً على ملاحظاتي وأهدافي التعليمية.',
                  ),
                ],
              ].map(([label, prompt]) => (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  onPress={() => send(prompt)}
                  style={{
                    backgroundColor: c.surface,
                    borderWidth: 1,
                    borderColor: c.border,
                    borderRadius: 18,
                    padding: 18,
                    marginBottom: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <Text
                    style={{
                      color: c.text,
                      fontSize: 16,
                      flex: 1,
                      fontWeight: '500',
                    }}
                  >
                    {label}
                  </Text>
                  <ArrowUpRight color={c.primary} size={19} />
                </Pressable>
              ))}
            </View>
          }
        />
        <View
          style={{
            maxWidth: 760,
            width: '100%',
            alignSelf: 'center',
            paddingHorizontal: 16,
            paddingTop: 10,
            paddingBottom: 10,
            borderTopWidth: 1,
            borderColor: c.border,
            backgroundColor: c.bg,
          }}
        >
          {state.error && !state.items.length && (
            <Pressable
              onPress={() => {
                void resumeCompanion();
              }}
            >
              <Text
                style={{
                  color: c.danger,
                  fontSize: 12,
                  lineHeight: 19,
                  marginBottom: 8,
                }}
              >
                {state.error}
              </Text>
            </Pressable>
          )}
          {state.sourceId && (
            <Pressable
              onPress={() => useCompanion.setState({ sourceId: undefined })}
            >
              <Body muted style={{ fontSize: 12, marginBottom: 8 }}>
                {t(
                  'Using selected saved item · tap to clear',
                  'باستخدام العنصر المحدد · اضغط للإلغاء',
                )}
              </Body>
            </Pressable>
          )}
          {!state.authorized && state.loaded && (
            <Pressable
              onPress={() => navigation.navigate('Settings')}
              style={{ paddingBottom: 10 }}
            >
              <Body muted style={{ fontSize: 13 }}>
                {t(
                  'Nexus LLM needs server setup. Your messages stay saved until it is ready.',
                  'أكمل إعداد Nexus LLM على الخادم. رسائلك محفوظة حتى يصبح جاهزًا.',
                )}
              </Body>
            </Pressable>
          )}
          <View
            style={{
              borderRadius: 24,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.surface,
              flexDirection: 'row',
              alignItems: 'flex-end',
              padding: 6,
              gap: 4,
            }}
          >
            {iconButton(
              t('Speak a request', 'قل طلبك'),
              dictate,
              voice ? (
                <ActivityIndicator color={c.primary} />
              ) : (
                <Mic size={20} color={c.muted} />
              ),
            )}
            <TextInput
              value={state.draft}
              onChangeText={draft => useCompanion.setState({ draft })}
              multiline
              maxLength={12000}
              accessibilityLabel={t(
                'Tell Nexus what you need',
                'أخبر Nexus بما تحتاجه',
              )}
              placeholder={t('Tell me what you need…', 'قل لي ما تحتاجه…')}
              placeholderTextColor={c.muted}
              style={{
                flex: 1,
                minHeight: 46,
                maxHeight: 130,
                fontSize: 16,
                lineHeight: 23,
                color: c.text,
                paddingVertical: 11,
                paddingHorizontal: 4,
                textAlignVertical: 'top',
                writingDirection: 'auto',
              }}
            />
            {state.busy ? <ActivityIndicator style={{ width: 46, height: 46 }} color={c.primary} /> : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Send message', 'إرسال الرسالة')}
                disabled={!state.draft.trim()}
                onPress={() => send()}
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 18,
                  backgroundColor: state.draft.trim() ? '#1B7068' : c.soft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Send size={20} color={state.draft.trim() ? '#fff' : c.muted} />
              </Pressable>
            )}
          </View>
          <Text
            accessibilityLiveRegion="polite"
            style={{
              fontSize: 11,
              color: c.muted,
              textAlign: 'center',
              marginTop: 8,
            }}
          >
            {offline
              ? t(
                  'Offline · requests stay on this phone',
                  'دون إنترنت · الطلبات محفوظة على الهاتف',
                )
              : state.busy
              ? state.phase
              : t(
                  'Nexus organizes your day',
                  'Nexus ينظم يومك',
                )}
          </Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
