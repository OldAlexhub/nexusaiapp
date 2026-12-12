import {Markdown} from './Markdown';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  Share,
  Modal,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Sparkles,
  Plus,
  History,
  ArrowUp,
  Mic,
  Copy,
  RotateCcw,
  Pin,
  Archive,
  X,
  Square,
  UserRound,
  Pencil,
  Trash2,
} from 'lucide-react-native';
import {
  useCompanion,
  loadOlderCompanion,
  sendCompanion,
  refreshCompanion,
  newCompanionThread,
  openCompanionThread,
  renameCompanionThread,
  archiveCompanionThread,
} from './companion';
import { Native } from './native';
import { request } from './services';
import { processAI, cancelInference } from './inference';
import { useApp } from './state';
import { Body, Button, Input, ErrorBox, useColors, useT } from './ui';
export function AskScreen({ navigation }: any) {
  const c = useColors(),
    t = useT(),
    state = useCompanion(),
    [text, setText] = useState(''),
    [history, setHistory] = useState(false),
    [search, setSearch] = useState(''),
    [archived, setArchived] = useState(false),
    [threads, setThreads] = useState<any[]>([]),
    [nextOffset,setNextOffset]=useState<number|null>(null),
    [error, setError] = useState<any>(null),
    [edit, setEdit] = useState<any>(null),
    [renaming, setRenaming] = useState<any>(null),
    [title, setTitle] = useState('');
  useEffect(() => {
    void refreshCompanion();
  }, []);
  async function load(offset=0) {
    try {
      const result=await request(`/assistant/threads?offset=${offset}&archived=${archived}&q=${encodeURIComponent(search)}`);
      setThreads(previous=>offset?[...previous,...result.items]:result.items);
      setNextOffset(result.nextOffset);
    } catch(e){setError(e);}
  }
  useEffect(() => {
    if (history) void load();
  }, [history, search, archived]);
  const icon = (label: string, Icon: any, action: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={action}
      style={{
        padding: 11,
        minHeight: 44,
        minWidth: 44,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon size={19} color={c.muted} />
    </Pressable>
  );
  async function send() {
    const value = text.trim();
    if (!value) return;
    setText('');
    try {
      if (edit) {
        await request(`/assistant/messages/${edit.id}/regenerate`, {
          prompt: value,
        });
        setEdit(null);
        void processAI();
        await refreshCompanion();
      } else await sendCompanion(value);
    } catch (e) {
      setText(value);
      setError(e);
    }
  }
  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={{ flex: 1, backgroundColor: c.bg }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 12,
            paddingVertical: 8,
          }}
        >
          {icon(t('Chat history', 'سجل المحادثات'), History, () =>
            setHistory(true),
          )}
          <View style={{ flex: 1 }}>
            <Text
              numberOfLines={1}
              style={{ color: c.text, fontSize: 18, fontWeight: '700' }}
            >
              {state.threadTitle || t('Ask Nexus', 'اسأل نيكسس')}
            </Text>
            <Text style={{ color: c.muted, fontSize: 11, marginTop: 3 }}>
              {t(
                'Your thoughts, with a little perspective.',
                'أفكارك، مع رؤية أوضح.',
              )}
            </Text>
          </View>
          {icon(t('New chat', 'محادثة جديدة'), Plus, () => {
            void newCompanionThread();
          })}
          {icon(t('Profile and settings', 'الملف والإعدادات'), UserRound, () =>
            navigation.navigate('Settings'),
          )}
        </View>
        <ScrollView
          contentContainerStyle={{ padding: 22, paddingBottom: 30 }}
          keyboardShouldPersistTaps="handled"
        >
          <ErrorBox error={error || state.error} />
          {state.nextBefore&&<Button secondary title={t('Load earlier messages','\u062a\u062d\u0645\u064a\u0644 \u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u0633\u0627\u0628\u0642\u0629')} onPress={()=>loadOlderCompanion().catch(setError)}/>}
          {state.items.length === 0 ? (
            <View
              style={{ alignItems: 'center', paddingVertical: 50, gap: 18 }}
            >
              <View
                style={{
                  padding: 23,
                  borderRadius: 30,
                  backgroundColor: c.soft,
                }}
              >
                <Sparkles size={34} color={c.primary} />
              </View>
              <Text
                style={{
                  color: c.text,
                  fontSize: 28,
                  fontWeight: '600',
                  textAlign: 'center',
                  lineHeight: 37,
                }}
              >
                {t('What’s on your mind?', 'ما الذي يشغل بالك؟')}
              </Text>
              <Body muted style={{ textAlign: 'center' }}>
                {t(
                  'A thought to untangle. A meeting to revisit. Something you want to remember.',
                  'فكرة تريد توضيحها. اجتماع تريد مراجعته. شيء تريد تذكره.',
                )}
              </Body>
              {[
                t('What did we decide?', 'ما الذي قررناه؟'),
                t(
                  'Help me prepare for my next meeting',
                  'ساعدني على التحضير للاجتماع القادم',
                ),
                t(
                  'Which commitments are still open?',
                  'ما الالتزامات التي ما زالت قائمة؟',
                ),
              ].map(p => (
                <Pressable
                  key={p}
                  onPress={() => setText(p)}
                  style={{
                    padding: 16,
                    borderRadius: 18,
                    backgroundColor: c.surface,
                    width: '100%',
                  }}
                >
                  <Text style={{ color: c.muted, fontSize: 14 }}>{p}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            state.items.map(r => (
              <View key={r.id} style={{ gap: 17, marginBottom: 28 }}>
                <View
                  style={{
                    backgroundColor: c.soft,
                    alignSelf: 'flex-end',
                    borderRadius: 21,
                    borderBottomEndRadius: 5,
                    padding: 17,
                    maxWidth: '90%',
                  }}
                >
                  <Body>{r.prompt}</Body>
                </View>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Sparkles size={18} color={c.primary} />
                  <View style={{ flex: 1, gap: 10 }}>
                    <Markdown text={state.activeId === r.id && state.partial ? state.partial : r.response || r.phase || t('Waiting for your phone','\u0628\u0627\u0646\u062a\u0638\u0627\u0631 \u0647\u0627\u062a\u0641\u0643')}/>
                    {r.error && <Body muted>{r.error}</Body>}
                    {r.result?.sources?.map((source:any,i:number)=><Button key={source.type+source.id} secondary title={'['+(i+1)+'] '+source.title} onPress={()=>{if(source.type==='memory')navigation.navigate('MemoryDetail',{id:source.id});else if(source.type==='transcript')navigation.navigate('ConversationDetail',{id:source.conversationId,partId:source.partId,timestamp:source.at});else if(source.type==='goal')navigation.navigate('Goals');else navigation.navigate('SavedDetail',{id:source.id});}}/>)}
                    {!!r.result?.changes?.length&&<Button secondary title={t('Undo saved changes','التراجع عن التغييرات المحفوظة')} onPress={()=>request('/companion/runs/'+r.id+'/undo',{}).then(()=>refreshCompanion()).catch(setError)}/>}
                    <View style={{ flexDirection: 'row', gap: 2 }}>
                      {r.response &&
                        icon(t('Copy response', 'نسخ الرد'), Copy, () => {
                          void Native.copyText(r.response);
                        })}
                      {r.response &&
                        icon(
                          t('Share response', 'مشاركة الرد'),
                          ArrowUp,
                          () => {
                            void Share.share({ message: r.response });
                          },
                        )}
                      {r.status === 'completed' &&
                        icon(
                          t('Regenerate response', 'إعادة إنشاء الرد'),
                          RotateCcw,
                          () => {
                            void request(
                              `/assistant/messages/${r.id}/regenerate`,
                              {},
                            )
                              .then(() => {
                                void refreshCompanion();
                                void processAI();
                              })
                              .catch(setError);
                          },
                        )}
                      {icon(t('Edit message', 'تعديل الرسالة'), Pencil, () => {
                        setEdit(r);
                        setText(r.prompt);
                      })}
                    </View>
                  </View>
                </View>
              </View>
            ))
          )}
        </ScrollView>
        <View
          style={{
            padding: 16,
            borderTopWidth: 1,
            borderTopColor: c.border,
            backgroundColor: c.bg,
          }}
        >
          {!state.authorized && (
            <Pressable
              onPress={() => navigation.navigate('Settings')}
              style={{ marginBottom: 10 }}
            >
              <Text
                style={{ color: c.primary, fontSize: 12, textAlign: 'center' }}
              >
                {t(
                  'Connect ChatGPT once in your profile',
                  'اربط ChatGPT مرة واحدة من ملفك',
                )}
              </Text>
            </Pressable>
          )}
          {edit && (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Body muted>{t('Editing message', 'تعديل الرسالة')}</Body>
              {icon(t('Cancel edit', 'إلغاء التعديل'), X, () => {
                setEdit(null);
                setText('');
              })}
            </View>
          )}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-end',
              backgroundColor: c.surface,
              borderRadius: 24,
              padding: 8,
              borderWidth: 1,
              borderColor: c.border,
            }}
          >
            {icon(t('Voice dictation', 'إملاء صوتي'), Mic, () => {
              void Native.dictate(useApp.getState().language)
                .then(v => {
                  if (v) setText(v);
                })
                .catch(setError);
            })}
            <TextInput
              accessibilityLabel={t('Message Nexus', 'رسالة إلى نيكسس')}
              placeholder={t(
                'Ask anything about your day…',
                'اسأل عن أي شيء في يومك…',
              )}
              placeholderTextColor={c.muted}
              value={text}
              onChangeText={setText}
              multiline
              style={{
                flex: 1,
                color: c.text,
                fontSize: 15,
                minHeight: 44,
                maxHeight: 150,
                padding: 11,
                textAlign: useApp.getState().language.startsWith('ar')
                  ? 'right'
                  : 'left',
              }}
            />
            {state.activeId ? (
              icon(t('Stop generating', 'إيقاف الرد'), Square, () => {
                void cancelInference().catch(setError);
              })
            ) : (
              <Pressable
                accessibilityLabel={t('Send message', 'إرسال الرسالة')}
                onPress={() => {
                  void send();
                }}
                disabled={!text.trim()}
                style={{
                  backgroundColor: c.primary,
                  borderRadius: 22,
                  padding: 11,
                  opacity: text.trim() ? 1 : 0.4,
                }}
              >
                <ArrowUp color="#fff" size={22} />
              </Pressable>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
      <Modal
        visible={history}
        onRequestClose={() => setHistory(false)}
        animationType="slide"
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: c.bg, padding: 22 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Text style={{ color: c.text, fontSize: 26, fontWeight: '700' }}>
              {t('Your conversations', 'محادثاتك')}
            </Text>
            {icon(t('Close history', 'إغلاق السجل'), X, () =>
              setHistory(false),
            )}
          </View>
          <Input
            label={t('Search chats', 'البحث في المحادثات')}
            value={search}
            onChangeText={setSearch}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              secondary
              title={
                archived
                  ? t('Active chats', 'المحادثات النشطة')
                  : t('Archived chats', 'المؤرشفة')
              }
              onPress={() => setArchived(!archived)}
            />
            <Button
              secondary
              title={t('Temporary chat', 'محادثة مؤقتة')}
              onPress={async () => {
                try {
                  const thread = await request('/assistant/threads', {
                    temporary: true,
                  });
                  await openCompanionThread(thread.id);
                  setHistory(false);
                  Alert.alert(
                    t('Temporary chat', 'محادثة مؤقتة'),
                    t(
                      'Stored on your server for 24 hours. It does not create permanent memories.',
                      'تُحفظ على خادمك لمدة ٢٤ ساعة ولا تُنشئ ذكريات دائمة.',
                    ),
                  );
                } catch (e) {
                  setError(e);
                }
              }}
            />
          </View>
          <ScrollView>
            {threads.map(th => (
              <View
                key={th.id}
                style={{
                  borderBottomWidth: 1,
                  borderBottomColor: c.border,
                  paddingVertical: 12,
                }}
              >
                <Pressable
                  onPress={async () => {
                    await openCompanionThread(th.id);
                    setHistory(false);
                  }}
                  style={{ paddingVertical: 10 }}
                >
                  <Text
                    style={{ color: c.text, fontSize: 16, fontWeight: '600' }}
                  >
                    {th.pinned ? '✦ ' : ''}
                    {th.title}
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 5 }}>
                    {new Date(th.updated_at).toLocaleDateString()}
                  </Text>
                </Pressable>
                <View style={{ flexDirection: 'row' }}>
                  {icon(t('Pin chat', 'تثبيت المحادثة'), Pin, () => {
                    void request(
                      `/assistant/threads/${th.id}`,
                      { pinned: !th.pinned },
                      'PUT',
                    )
                      .then(load)
                      .catch(setError);
                  })}
                  {icon(
                    archived
                      ? t('Restore chat', 'استعادة المحادثة')
                      : t('Archive chat', 'أرشفة المحادثة'),
                    Archive,
                    () => {
                      void (
                        archived
                          ? request(`/assistant/threads/${th.id}/restore`, {})
                          : archiveCompanionThread(th.id)
                      )
                        .then(load)
                        .catch(setError);
                    },
                  )}
                  <Button
                    secondary
                    title={t('Rename', 'إعادة تسمية')}
                    onPress={() => {
                      setRenaming(th);
                      setTitle(th.title);
                    }}
                  />
                  {icon(t('Delete chat', 'حذف المحادثة'), Trash2, () =>
                    Alert.alert(
                      t('Delete this chat?', 'حذف هذه المحادثة؟'),
                      t(
                        'This permanently deletes its messages.',
                        'سيؤدي هذا إلى حذف رسائلها نهائيا.',
                      ),
                      [
                        { text: t('Cancel', 'إلغاء'), style: 'cancel' },
                        {
                          text: t('Delete', 'حذف'),
                          style: 'destructive',
                          onPress: () => {
                            void request(
                              `/assistant/threads/${th.id}/permanent`,
                              { confirm: 'delete' },
                              'DELETE',
                            )
                              .then(async () => {
                                if (state.threadId === th.id)
                                  await newCompanionThread();
                                await load();
                              })
                              .catch(setError);
                          },
                        },
                      ],
                    ),
                  )}
                </View>
              </View>
            ))}
          {nextOffset!==null&&<Button secondary title={t('Load more chats','\u062a\u062d\u0645\u064a\u0644 \u0645\u062d\u0627\u062f\u062b\u0627\u062a \u0623\u062e\u0631\u0649')} onPress={()=>load(nextOffset)}/>}
        </ScrollView>
          {renaming && (
            <View
              style={{
                padding: 16,
                backgroundColor: c.surface,
                borderRadius: 18,
                gap: 10,
              }}
            >
              <Input
                label={t('Chat title', 'عنوان المحادثة')}
                value={title}
                onChangeText={setTitle}
              />
              <Button
                title={t('Save title', 'حفظ العنوان')}
                onPress={async () => {
                  try {
                    await renameCompanionThread(renaming.id, title);
                    setRenaming(null);
                    await load();
                  } catch (e) {
                    setError(e);
                  }
                }}
              />
              <Button
                secondary
                title={t('Cancel', 'إلغاء')}
                onPress={() => setRenaming(null)}
              />
            </View>
          )}
          <ErrorBox error={error} />
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
