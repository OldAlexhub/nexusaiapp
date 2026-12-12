import React, { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Page,
  Heading,
  Title,
  Body,
  Input,
  Button,
  Card,
  Tag,
  ErrorBox,
  useT,
  useColors,
} from './ui';
import { read, request } from './services';
const kinds = [
  'fact',
  'preference',
  'person',
  'relationship',
  'event',
  'decision',
  'commitment',
  'instruction',
  'idea',
  'project',
  'knowledge',
  'goal',
  'lesson',
  'issue',
];
const tags=(value:string='')=>[...new Set(value.split(/[,\u060c]/).map(s=>s.trim()).filter(Boolean))];
export function MemoryDetailScreen({ route, navigation }: any) {
  const id = route.params?.id,
    t = useT(),
    c = useColors(),
    cache = useQueryClient(),
    fresh = !id;
  const q = useQuery({
    queryKey: ['memory-detail', id],
    queryFn: () => read('/product/memory/' + id),
    enabled: !!id,
  });
  const [draft, setDraft] = useState<any>(
      fresh
        ? { title: '', content: '', kind: 'fact', classification: 'personal' }
        : null,
    ),
    [error, setError] = useState<any>(null),
    [busy, setBusy] = useState(false),
    [term, setTerm] = useState(''),
    [linking, setLinking] = useState(''),
    [history, setHistory] = useState(false);
  const revisions = useQuery({
    queryKey: ['memory-revisions', id],
    queryFn: () => read('/product/memory/' + id + '/revisions'),
    enabled: !!id && history,
  });
  const candidates = useQuery({
    queryKey: ['memory-candidates', term],
    queryFn: () => read('/product/memory?q=' + encodeURIComponent(term)),
    enabled: !!linking,
  });
  useEffect(() => {
    setDraft(
      fresh
        ? { title: '', content: '', kind: 'fact', classification: 'personal' }
        : null,
    );
    setLinking('');
    setHistory(false);
  }, [id, fresh]);
  const m = q.data;
  async function change(patch: any) {
    setBusy(true);
    try {
      await request(
        '/product/memory/' + id,
        { version: m.version, ...patch },
        'PUT',
      );
      setDraft(null);
      await cache.invalidateQueries();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  async function link(other: any) {
    setBusy(true);
    try {
      await request('/product/memory/' + id + '/link', {
        version: m.version,
        otherId: other.id,
        otherVersion: other.version,
        relation: linking,
      });
      setLinking('');
      await cache.invalidateQueries();
      if (linking === 'duplicate_of')
        navigation.replace('MemoryDetail', { id: other.id });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page>
      <Heading
        title={
          fresh
            ? t('Keep a thought', 'احفظ فكرة')
            : m?.title ?? t('Memory', 'الذاكرة')
        }
        subtitle={
          fresh
            ? t('A note you choose to remember.', 'ملاحظة تختار الاحتفاظ بها.')
            : t(
                'Meaning, evidence and connections.',
                'المعنى والأدلة والروابط.',
              )
        }
      />
      <ErrorBox error={error || q.error} />
      {draft ? (
        <>
          <Input
            label={t('Title', 'العنوان')}
            value={draft.title}
            onChangeText={title => setDraft({ ...draft, title })}
          />
          <Input
            multiline
            label={t('What matters', 'ما الذي يهمك')}
            value={draft.content}
            onChangeText={content => setDraft({ ...draft, content })}
          />
          {fresh && (
            <>
              <Body muted>{t('Kind', 'النوع')}</Body>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {kinds.map(kind => (
                  <Pressable
                    key={kind}
                    onPress={() => setDraft({ ...draft, kind })}
                    style={{
                      padding: 12,
                      backgroundColor: draft.kind === kind ? c.soft : c.surface,
                      borderRadius: 16,
                    }}
                  >
                    <Text style={{ color: c.text }}>{kind}</Text>
                  </Pressable>
                ))}
              </View>
              <Body muted>{t('Privacy', 'الخصوصية')}</Body>
              {['personal', 'professional', 'restricted'].map(
                classification => (
                  <Button
                    key={classification}
                    secondary
                    title={
                      (draft.classification === classification ? '✓ ' : '') +
                      classification
                    }
                    onPress={() => setDraft({ ...draft, classification })}
                  />
                ),
              )}
            </>
          )}
          <Input label={t('People · separated by commas','الأشخاص · افصل بفاصلة')} value={draft.peopleText??''} onChangeText={peopleText=>setDraft({...draft,peopleText})}/>
          <Input label={t('Topics · separated by commas','الموضوعات · افصل بفاصلة')} value={draft.topicsText??''} onChangeText={topicsText=>setDraft({...draft,topicsText})}/>
          <Button
            busy={busy}
            title={t('Save memory', 'حفظ الذكرى')}
            onPress={async () => {
              if (!fresh)
                return change({ title: draft.title, content: draft.content, entities:tags(draft.peopleText),topics:tags(draft.topicsText) });
              setBusy(true);
              try {
                const created = await request('/product/memory', {title:draft.title,content:draft.content,kind:draft.kind,classification:draft.classification,entities:tags(draft.peopleText),topics:tags(draft.topicsText)});
                await cache.invalidateQueries();
                navigation.replace('MemoryDetail', { id: created.id });
              } catch (e) {
                setError(e);
              } finally {
                setBusy(false);
              }
            }}
          />
          {!fresh && (
            <Button
              secondary
              title={t('Cancel', 'إلغاء')}
              onPress={() => setDraft(null)}
            />
          )}
        </>
      ) : (
        m && (
          <>
            <Tag text={m.kind + ' · ' + m.status} />
            <Body style={{ fontSize: 18, lineHeight: 28, marginVertical: 18 }}>
              {m.content}
            </Body>
            <Body muted>{m.classification}</Body>
            <Button
              secondary
              title={t('Edit memory', 'تعديل الذكرى')}
              onPress={() => setDraft({ title: m.title, content: m.content, peopleText:(m.entities??[]).join(", "),topicsText:(m.topics??[]).join(", ") })}
            />
            <Button
              secondary
              title={
                m.status === 'confirmed'
                  ? t('Mark as unverified', 'تحديد كغير مؤكدة')
                  : t('Mark accurate (optional)', 'تحديد كدقيقة (اختياري)')
              }
              onPress={() =>
                change({
                  status: m.status === 'confirmed' ? 'unverified' : 'confirmed',
                })
              }
            />
            <Body muted>{m.status === 'needs_review'
              ? t('The source changed. This memory stays out of Ask until corrected.','تغير المصدر. لن تُستخدم هذه الذكرى في المحادثات حتى تصحيحها.')
              : t('Already saved. Marking it accurate is optional; it is not required for recall when allowed by your privacy settings.','محفوظة بالفعل. تأكيد دقتها اختياري ولا يلزم لاسترجاعها عندما تسمح إعدادات الخصوصية.')}</Body>
            <Title>{t('Evidence', 'الأدلة')}</Title>
            {m.sources?.map((s: any) => (
              <Card key={s.id}>
                {s.source_quote ? (
                  <Body>“{s.source_quote}”</Body>
                ) : (
                  <Body muted>{t('Written by you.', 'كتبتها أنت.')}</Body>
                )}
                {s.source_conversation_id && (
                  <Button
                    secondary
                    title={t(
                      'Open source conversation',
                      'فتح المحادثة الأصلية',
                    )}
                    onPress={() =>
                      navigation.navigate('ConversationDetail', {
                        id: s.source_conversation_id,
                        partId: s.source_part_id,
                        timestamp: s.source_timestamp,
                      })
                    }
                  />
                )}
              </Card>
            ))}
            <Title>{t('Connections', 'الروابط')}</Title>
            {m.links?.map((l: any) => (
              <Card key={l.id}>
                <Tag text={l.relation + ' ' + l.status} />
                {l.status === 'proposed' && (
                  <Button
                    title={t(
                      'Confirm connection',
                      '\u062a\u0623\u0643\u064a\u062f \u0627\u0644\u0631\u0627\u0628\u0637',
                    )}
                    onPress={async () => {
                      try {
                        await request(
                          '/product/memory-links/' + l.id + '/confirm',
                          {},
                        );
                        await cache.invalidateQueries();
                      } catch (e) {
                        setError(e);
                      }
                    }}
                  />
                )}
                <Button
                  secondary
                  title={l.title}
                  onPress={() =>
                    navigation.push('MemoryDetail', {
                      id: l.from_id === id ? l.to_id : l.from_id,
                    })
                  }
                />
                <Body muted>{l.reason}</Body>
                <Button
                  secondary
                  title={t(
                    'Remove connection / undo merge',
                    'إزالة الرابط أو التراجع عن الدمج',
                  )}
                  onPress={async () => {
                    try {
                      await request(
                        '/product/memory-links/' + l.id,
                        {},
                        'DELETE',
                      );
                      await cache.invalidateQueries();
                    } catch (e) {
                      setError(e);
                    }
                  }}
                />
              </Card>
            ))}
            <View style={{ gap: 6 }}>
              {[
                ['related', t('Connect a memory', 'ربط ذكرى')],
                [
                  'duplicate_of',
                  t('Merge into another memory', 'دمج في ذكرى أخرى'),
                ],
                ['contradicts', t('Mark a contradiction', 'تحديد تعارض')],
                [
                  'supersedes',
                  t(
                    'This changes an earlier decision',
                    'هذه تعدّل قرارًا سابقًا',
                  ),
                ],
              ].map(([kind, label]) => (
                <Button
                  key={kind}
                  secondary
                  title={label}
                  onPress={() => setLinking(kind)}
                />
              ))}
            </View>
            {linking && (
              <Card>
                <Title>
                  {t('Choose the other memory', 'اختر الذكرى الأخرى')}
                </Title>
                <Input
                  label={t('Search memories', 'ابحث في الذكريات')}
                  value={term}
                  onChangeText={setTerm}
                />
                <ErrorBox error={candidates.error} />
                {candidates.data?.items
                  ?.filter((x: any) => x.id !== id)
                  .map((x: any) => (
                    <Button
                      key={x.id}
                      secondary
                      busy={busy}
                      title={x.title}
                      onPress={() => link(x)}
                    />
                  ))}
                <Button
                  secondary
                  title={t('Cancel', 'إلغاء')}
                  onPress={() => setLinking('')}
                />
              </Card>
            )}
            {!!m.related?.length && (
              <Title>
                {t('Shared people and topics', 'أشخاص وموضوعات مشتركة')}
              </Title>
            )}
            {m.related?.map((x: any) => (
              <Button
                key={x.id}
                secondary
                title={x.title}
                onPress={() => navigation.push('MemoryDetail', { id: x.id })}
              />
            ))}
            <Button
              secondary
              title={
                m.excluded
                  ? t('Include in AI context', 'تضمين في سياق الذكاء الاصطناعي')
                  : t(
                      'Exclude from AI context',
                      'استبعاد من سياق الذكاء الاصطناعي',
                    )
              }
              onPress={() => change({ excluded: !m.excluded })}
            />
            <Button
              secondary
              title={
                m.archived
                  ? t('Restore memory', 'استعادة الذكرى')
                  : t('Archive memory', 'أرشفة الذكرى')
              }
              onPress={() => change({ archived: !m.archived })}
            />
            <Button
              secondary
              title={t('Revision history', 'سجل التعديلات')}
              onPress={() => setHistory(!history)}
            />
            {history && (
              <>
                <ErrorBox error={revisions.error} />
                {revisions.data?.items?.map((v: any) => (
                  <Card key={v.id}>
                    <Body muted>{new Date(v.created_at).toLocaleString()}</Body>
                    <Title>{v.snapshot.title}</Title>
                    <Body>{v.snapshot.content}</Body>
                  </Card>
                ))}
              </>
            )}
            <Button
              secondary
              title={t('Delete permanently', 'حذف نهائي')}
              onPress={() =>
                Alert.alert(
                  t('Delete this memory?', 'حذف هذه الذكرى؟'),
                  t(
                    'Its revisions and retrieval index will also be removed. Existing backups retain their expiry.',
                    'ستُحذف تعديلاتها وفهرس البحث. تحتفظ النسخ الاحتياطية بمدة صلاحيتها.',
                  ),
                  [
                    { text: t('Cancel', 'إلغاء'), style: 'cancel' },
                    {
                      text: t('Delete', 'حذف'),
                      style: 'destructive',
                      onPress: async () => {
                        try {
                          await request('/product/memory/' + id, {}, 'DELETE');
                          await cache.invalidateQueries();
                          navigation.goBack();
                        } catch (e) {
                          setError(e);
                        }
                      },
                    },
                  ],
                )
              }
            />
          </>
        )
      )}
    </Page>
  );
}
