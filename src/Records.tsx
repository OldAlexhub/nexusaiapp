import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
  Switch,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import {
  Plus,
  Search,
  BookOpen,
  Upload,
  ChevronRight,
} from 'lucide-react-native';
import {
  kinds,
  kindModule,
  classifications,
  statuses,
  type Kind,
  type Module,
  type LifeRecord,
} from '../shared/core/index';
import {
  fields,
  kindLabels,
  moduleLabels,
} from '../shared/core/forms';
import { read, request, saveRecord, importTranscript } from './services';
import { Native } from './native';
import {
  Page,
  Card,
  Heading,
  Body,
  Title,
  Button,
  Input,
  Select,
  DateField,
  Sheet,
  ErrorBox,
  Empty,
  Tag,
  styles,
  useColors,
  useT,
} from './ui';
const label = (v: string) =>
  v.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
const date = (v?: string | null) => (v ? new Date(v).toLocaleString() : '');
export function Editor({
  kind,
  record,
  onClose,
  parentId,
}: {
  kind: Kind;
  record?: LifeRecord;
  onClose: () => void;
  parentId?: string;
}) {
  const c = useColors(),
    t = useT(),
    cache = useQueryClient();
  const [form, setForm] = useState<any>(
    record
      ? {
          kind: record.kind,
          title: record.title,
          content: record.content,
          classification: record.classification,
          status: record.status,
          source: record.source,
          eventAt: record.event_at,
          dueAt: record.due_at,
          parentId: record.parent_id,
          data: record.data,
        }
      : {
          kind,
          title: '',
          content: '',
          classification:
            kindModule[kind] === 'worship'
              ? 'religious'
              : kindModule[kind] === 'family'
                ? 'family'
                : kindModule[kind] === 'meetings'
                  ? 'professional'
                  : 'personal',
          status: kind === 'action' ? 'proposed' : 'active',
          source: 'manual',
          parentId: parentId ?? null,
          data: {},
        },
  );
  const parents = useQuery({
    queryKey: ['records', 'parents'],
    queryFn: () => read('/records?limit=100'),
  });
  const mutation = useMutation({
    mutationFn: () => saveRecord(form, record),
    onSuccess: () => {
      cache.invalidateQueries();
      onClose();
    },
  });
  const set = (k: string, v: any) => setForm({ ...form, [k]: v }),
    setData = (k: string, v: any) => {
      const data = { ...form.data };
      if (v === '' || v === undefined) delete data[k];
      else data[k] = v;
      setForm({ ...form, data });
    };
  return (
    <Sheet
      visible
      title={`${record ? t('Edit', 'تعديل') : t('Add', 'إضافة')} ${kindLabels[kind]}`}
      onClose={onClose}
    >
      <ErrorBox error={mutation.error} />
      <Input
        label={t('Title', 'العنوان')}
        value={form.title}
        onChangeText={v => set('title', v)}
      />
      <Input
        label={t('Notes', 'الملاحظات')}
        multiline
        value={form.content}
        onChangeText={v => set('content', v)}
      />
      <Select
        label={t('Privacy', 'الخصوصية')}
        value={form.classification}
        options={classifications.map(v => ({ value: v, label: label(v) }))}
        onChange={v => set('classification', v)}
      />
      <Select
        label={t('Status', 'الحالة')}
        value={form.status}
        options={statuses.map(v => ({ value: v, label: label(v) }))}
        onChange={v => set('status', v)}
      />
      <Select
        label={t('Related record', 'السجل المرتبط')}
        value={form.parentId ?? ''}
        options={[
          { value: '', label: t('None', 'بدون') },
          ...(parents.data?.items ?? [])
            .filter(
              (r: LifeRecord) =>
                r.id !== record?.id &&
                [
                  'project',
                  'meeting',
                  'subject',
                  'person',
                  'worship_goal',
                  'lesson',
                ].includes(r.kind),
            )
            .map((r: LifeRecord) => ({ value: r.id, label: r.title })),
        ]}
        onChange={v => set('parentId', v || null)}
      />
      <DateField
        label="Event date"
        value={form.eventAt}
        onChange={v => set('eventAt', v)}
      />
      <DateField
        label="Due date"
        value={form.dueAt}
        onChange={v => set('dueAt', v)}
      />
      {fields[kind].map(f =>
        f.type === 'boolean' ? (
          <View
            key={f.key}
            style={[
              styles.row,
              { justifyContent: 'space-between', marginBottom: 18 },
            ]}
          >
            <Body style={{ flex: 1 }}>{f.label}</Body>
            <Switch
              accessibilityLabel={f.label}
              value={form.data[f.key] ?? false}
              onValueChange={v => setData(f.key, v)}
              trackColor={{ true: c.primary }}
            />
          </View>
        ) : f.type === 'select' ? (
          <Select
            key={f.key}
            label={f.label}
            value={form.data[f.key] ?? ''}
            options={[
              { value: '', label: t('Choose…', 'اختر…') },
              ...(f.options ?? [])
                .filter(Boolean)
                .map(v => ({ value: v, label: label(v) })),
            ]}
            onChange={v => setData(f.key, v)}
          />
        ) : (
          <Input
            key={f.key}
            label={f.label}
            multiline={f.type === 'long'}
            value={
              f.type === 'list'
                ? (form.data[f.key] ?? []).join(', ')
                : String(form.data[f.key] ?? '')
            }
            keyboardType={f.type === 'number' ? 'numeric' : undefined}
            hint={f.hint}
            onChangeText={v =>
              setData(
                f.key,
                f.type === 'number'
                  ? v === ''
                    ? undefined
                    : Number(v)
                  : f.type === 'list'
                    ? v
                        .split(',')
                        .map(x => x.trim())
                        .filter(Boolean)
                    : v,
              )
            }
          />
        ),
      )}
      <Button
        title={t('Save', 'حفظ')}
        busy={mutation.isPending}
        onPress={() => mutation.mutate()}
      />
      <Body muted style={{ fontSize: 12, marginTop: 10 }}>
        {t(
          'Changes are stored securely on your phone before synchronization.',
          'يتم حفظ التغييرات بأمان على هاتفك قبل المزامنة.',
        )}
      </Body>
    </Sheet>
  );
}
export function Detail({
  record,
  onClose,
}: {
  record: LifeRecord;
  onClose: () => void;
}) {
  const cache = useQueryClient(),
    t = useT(),
    [edit, setEdit] = useState(false),
    [answer, setAnswer] = useState(false),
    [notice, setNotice] = useState('');
  const query = useQuery({
    queryKey: ['record', record.id],
    queryFn: () => read<LifeRecord>(`/records/${record.id}`),
    initialData: record,
  });
  const r = query.data;
  const children = useQuery({
    queryKey: ['records', 'children', r.id],
    queryFn: () => read(`/records?parentId=${r.id}&limit=100`),
  });
  const [child, setChild] = useState<LifeRecord | null>(null);
  const mutation = useMutation({
    mutationFn: async (action: string) => {
      if (action === 'delete')
        return request(`/records/${r.id}`, { version: r.version }, 'DELETE');
      if (action === 'analyze') return request(`/meetings/${r.id}/actions`, {});
      if (action === 'resume') return request(`/projects/${r.id}/resume`);
      if (action.startsWith('review:'))
        return request(`/flashcards/${r.id}/review`, {
          version: r.version,
          quality: Number(action.slice(7)),
        });
      return request(`/records/${r.id}/complete`, { version: r.version });
    },
    onSuccess: (v, action) => {
      cache.invalidateQueries();
      if (action === 'delete') onClose();
      else if (action === 'resume')
        setNotice(
          v.nextAction ??
            t(
              'Save a development session to capture your next action.',
              'احفظ جلسة تطوير لتسجيل خطوتك التالية.',
            ),
        );
      else if (action === 'analyze')
        setNotice(
          `${v.candidates.length} candidates saved for review. No owners or deadlines invented.`,
        );
      else setNotice(t('Saved', 'تم الحفظ'));
    },
  });
  return (
    <Sheet visible title={r.title} onClose={onClose}>
      <View style={[styles.wrap, { marginBottom: 18 }]}>
        <Tag text={kindLabels[r.kind]} />
        <Tag text={label(r.status)} />
                {(r as any).pending && <Tag text={t('Pending sync','بانتظار المزامنة')} />}
        <Tag text={label(r.classification)} />
      </View>
      <ErrorBox error={mutation.error} />
      {notice && (
        <Card>
          <Body>{notice}</Body>
        </Card>
      )}
      {r.kind === 'action' && (!r.data.owner || !r.due_at) && (
        <Card>
          <Body>
            {t(
              'Review required. Missing owner or deadline is not inferred from the transcript.',
              'المراجعة مطلوبة. لا يتم افتراض المسؤول أو الموعد النهائي.',
            )}
          </Body>
        </Card>
      )}
      <Body style={{ marginBottom: 22 }}>
        {r.content || t('No additional notes.', 'لا توجد ملاحظات إضافية.')}
      </Body>
      {r.kind === 'flashcard' ? (
        <Card>
          <Button
            title={
              answer
                ? t('Hide answer', 'إخفاء الإجابة')
                : t('Reveal answer', 'عرض الإجابة')
            }
            secondary
            onPress={() => setAnswer(!answer)}
          />
          {answer && (
            <>
              <Body style={{ marginVertical: 16 }}>{r.data.answer}</Body>
              <Button
                title={t('Again', 'مرة أخرى')}
                secondary
                onPress={() => mutation.mutate('review:1')}
              />
              <Button
                title={t('Hard', 'صعب')}
                secondary
                onPress={() => mutation.mutate('review:3')}
              />
              <Button
                title={t('Remembered', 'تذكرتها')}
                onPress={() => mutation.mutate('review:5')}
              />
            </>
          )}
        </Card>
      ) : (
        fields[r.kind]
          .filter(
            f =>
              r.data[f.key] !== undefined &&
              r.data[f.key] !== '' &&
              (!Array.isArray(r.data[f.key]) || r.data[f.key].length),
          )
          .map(f => (
            <Card key={f.key}>
              <Title>{f.label}</Title>
              <Body
                style={
                  f.key === 'arabic'
                    ? {
                        fontSize: 25,
                        lineHeight: 45,
                        writingDirection: 'rtl',
                        textAlign: 'right',
                      }
                    : undefined
                }
              >
                {typeof r.data[f.key] === 'boolean'
                  ? r.data[f.key]
                    ? 'Yes'
                    : 'No'
                  : Array.isArray(r.data[f.key])
                    ? r.data[f.key].join(', ')
                    : String(r.data[f.key])}
              </Body>
            </Card>
          ))
      )}
      <Body muted style={{ fontSize: 13, marginBottom: 20 }}>
        {t('Source', 'المصدر')}: {r.source}
        {'\n'}
        {t('Updated', 'آخر تعديل')}: {date(r.updated_at)}
        {r.due_at ? `\n${t('Due', 'الموعد')}: ${date(r.due_at)}` : ''}
      </Body>
      {children.data?.items.length > 0 && (
        <Card>
          <Title>{t('Related records', 'السجلات المرتبطة')}</Title>
          {children.data.items.map((v: LifeRecord) => (
            <Pressable
              key={v.id}
              onPress={() => setChild(v)}
              style={{ paddingVertical: 12 }}
            >
              <Body>{v.title}</Body>
              <Tag text={label(v.status)} />
            </Pressable>
          ))}
        </Card>
      )}
      <Button
        title={t('Edit record', 'تعديل السجل')}
        secondary
        onPress={() => setEdit(true)}
      />
      {['task', 'action', 'lesson', 'event', 'issue', 'milestone'].includes(
        r.kind,
      ) &&
        !['completed', 'proposed'].includes(r.status) && (
          <Button
            title={t('Mark complete', 'تم الإنجاز')}
            onPress={() => mutation.mutate('complete')}
          />
        )}
      {r.kind === 'meeting' && (
        <Button
          title={t('Find action candidates', 'استخراج إجراءات للمراجعة')}
          onPress={() => mutation.mutate('analyze')}
        />
      )}
      {r.kind === 'project' && (
        <Button
          title={t('Where did I stop?', 'أين توقفت؟')}
          onPress={() => mutation.mutate('resume')}
        />
      )}
      <Button
        title={t('Read aloud', 'قراءة بصوت مسموع')}
        secondary
        onPress={() =>
          Native.speak([r.title, r.content].join('. '), 'en').catch(e =>
            setNotice(e.message),
          )
        }
      />
      <Button
        title={t('Delete record', 'حذف السجل')}
        secondary
        onPress={() =>
          Alert.alert(
            t('Delete this record?', 'حذف هذا السجل؟'),
            t(
              'Revision history will be retained.',
              'سيتم الاحتفاظ بسجل التعديلات.',
            ),
            [
              { text: t('Keep', 'احتفاظ'), style: 'cancel' },
              {
                text: t('Delete', 'حذف'),
                style: 'destructive',
                onPress: () => mutation.mutate('delete'),
              },
            ],
          )
        }
      />
      {edit && (
        <Editor kind={r.kind} record={r} onClose={() => setEdit(false)} />
      )}
      {child && <Detail record={child} onClose={() => setChild(null)} />}
    </Sheet>
  );
}
export function ImportSheet({
  initial,
  onClose,
}: {
  initial?: any;
  onClose: () => void;
}) {
  const t = useT(),
    cache = useQueryClient(),
    [title, setTitle] = useState(initial?.title ?? ''),
    [text, setText] = useState(initial?.text ?? ''),
    [filename, setFilename] = useState(
      initial?.filename ?? 'pasted-transcript.txt',
    ),
    [privacy, setPrivacy] = useState('professional');
  const mutation = useMutation({
    mutationFn: () =>
      importTranscript({ title, text, filename, classification: privacy }),
    onSuccess: () => {
      cache.invalidateQueries();
      onClose();
    },
  });
  return (
    <Sheet
      visible
      title={t('Import from MemoMind', 'استيراد من MemoMind')}
      onClose={onClose}
    >
      <Body muted style={{ marginBottom: 20 }}>
        {t(
          'Export or share a transcript from MemoMind. Nexus adds decisions and follow-through.',
          'صدّر النص أو شاركه من MemoMind. يضيف Nexus متابعة القرارات والالتزامات.',
        )}
      </Body>
      <ErrorBox error={mutation.error} />
      <Button
        secondary
        title={t('Choose a text file', 'اختر ملف نصي')}
        onPress={async () => {
          try {
            const raw = await Native.pickTranscript();
            if (raw) {
              const v = JSON.parse(raw);
              setTitle(v.title);
              setText(v.text);
              setFilename(v.filename);
            }
          } catch (e) {
            Alert.alert('Import', (e as Error).message);
          }
        }}
      />
      <Input
        label={t('Meeting title', 'عنوان الاجتماع')}
        value={title}
        onChangeText={setTitle}
      />
      <Input
        label={t('Transcript', 'النص')}
        multiline
        value={text}
        onChangeText={setText}
      />
      <Select
        label={t('Privacy', 'الخصوصية')}
        value={privacy}
        onChange={setPrivacy}
        options={['professional', 'personal', 'restricted'].map(v => ({
          value: v,
          label: label(v),
        }))}
      />
      <Button
        title={t('Import transcript', 'استيراد النص')}
        onPress={() => mutation.mutate()}
        busy={mutation.isPending}
        disabled={!title || !text}
      />
    </Sheet>
  );
}
export function ModuleScreen({
  route,
}: {
  route: { params: { module: Module } };
}) {
  const module = route.params.module,
    c = useColors(),
    t = useT(),
    [kind, setKind] = useState(''),
    [search, setSearch] = useState(''),
    [q, setQ] = useState(''),
    [offset, setOffset] = useState(0),
    [editor, setEditor] = useState<Kind | null>(null),
    [selected, setSelected] = useState<LifeRecord | null>(null),
    [importing, setImporting] = useState(false);
  const query = useQuery({
    queryKey: ['records', module, kind, q, offset],
    queryFn: () =>
      read(
        `/records?module=${module}&limit=30&offset=${offset}${kind ? `&kind=${kind}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`,
      ),
  });
  const available = kinds.filter(k => kindModule[k] === module);
  return (
    <Page onRefresh={() => query.refetch()} refresh={query.isRefetching}>
      <Heading
        title={moduleLabels[module]}
        subtitle={t(
          'Your context, ready when you need it.',
          'كل ما يهمك، جاهز عندما تحتاجه.',
        )}
      />
      <Select
        label={t('Show', 'عرض')}
        value={kind}
        onChange={v => {
          setKind(v);
          setOffset(0);
        }}
        options={[
          { value: '', label: t('All records', 'كل السجلات') },
          ...available.map(k => ({ value: k, label: kindLabels[k] })),
        ]}
      />
      <Input
        label={t('Search', 'بحث')}
        value={search}
        onChangeText={setSearch}
      />
      <View style={[styles.row, { marginBottom: 16 }]}>
        <View style={{ flex: 1 }}>
          <Button
            title={t('Search', 'بحث')}
            secondary
            onPress={() => {
              setQ(search);
              setOffset(0);
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            title={t('Add record', 'إضافة سجل')}
            onPress={() => setEditor((kind || available[0]) as Kind)}
            icon={<Plus size={18} color="#fff" />}
          />
        </View>
      </View>
      {module === 'meetings' && (
        <Button
          title={t('Import from MemoMind', 'استيراد من MemoMind')}
          secondary
          onPress={() => setImporting(true)}
          icon={<Upload size={17} color={c.primary} />}
        />
      )}
      <ErrorBox error={query.error} />
      {query.isPending ? (
        <ActivityIndicator color={c.primary} />
      ) : query.data?.items.length ? (
        query.data.items.map((r: LifeRecord) => (
          <Pressable
            accessibilityRole="button"
            key={r.id}
            onPress={() => setSelected(r)}
          >
            <Card>
              <View style={[styles.row, { marginBottom: 10 }]}>
                <BookOpen size={20} color={c.primary} />
                <Body style={{ fontWeight: '600', flex: 1 }}>{r.title}</Body>
                <ChevronRight size={18} color={c.muted} />
              </View>
              <Body muted style={{ fontSize: 14, marginBottom: 12 }}>
                {r.content.slice(0, 120) || kindLabels[r.kind]}
              </Body>
              <View style={styles.wrap}>
                <Tag text={label(r.status)} />
                {(r as any).pending && <Tag text={t('Pending sync','بانتظار المزامنة')} />}
                {r.due_at && <Tag text={date(r.due_at)} />}
              </View>
            </Card>
          </Pressable>
        ))
      ) : (
        <Empty
          title={t('Your space starts here', 'مساحتك تبدأ من هنا')}
          message={t(
            'Save something useful, and bring it with you.',
            'احفظ ما يفيدك ليكون معك دائماً.',
          )}
        />
      )}
      <View style={styles.row}>
        {offset > 0 && (
          <Button
            secondary
            title={t('Previous', 'السابق')}
            onPress={() => setOffset(offset - 30)}
          />
        )}
        {query.data?.nextOffset != null && (
          <Button
            secondary
            title={t('Next page', 'الصفحة التالية')}
            onPress={() => setOffset(query.data.nextOffset)}
          />
        )}
      </View>
      {editor && <Editor kind={editor} onClose={() => setEditor(null)} />}
      {selected && (
        <Detail record={selected} onClose={() => setSelected(null)} />
      )}
      {importing && <ImportSheet onClose={() => setImporting(false)} />}
    </Page>
  );
}
