import React, { useState } from 'react';
import {
  View,
  Switch,
  PermissionsAndroid,
  Platform,
  Linking,
  Alert,
  I18nManager,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { modules, classifications } from '../shared/core/index';
import { Native, saveCache } from './native';
import { read, request, synchronize, refreshPending } from './services';
import { useApp } from './state';
import {
  Page,
  Heading,
  Title,
  Body,
  Card,
  Button,
  Input,
  Select,
  Sheet,
  ErrorBox,
  Tag,
  styles,
  useT,
} from './ui';
export function SyncScreen() {
  const t = useT(),
    cache = useQueryClient(),
    pending = useQuery({ queryKey: ['pending'], queryFn: refreshPending }),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function sync() {
    setBusy(true);
    try {
      await synchronize();
      cache.invalidateQueries();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function retainAsNew(p: any) {
    try {
      const record = {
        ...p.operation.record,
        id: await Native.uuid(),
        title: p.operation.record.title + ' (recovered copy)',
      };
      await Native.resolvePending(
        p.id,
        JSON.stringify({
          operationId: await Native.uuid(),
          action: 'create',
          record,
        }),
      );
      await sync();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Page>
      <Heading
        title={t('Sync & recovery', 'المزامنة والاسترداد')}
        subtitle={t(
          'Pending changes stay on your phone until Nexus accepts them.',
          'تظل التغييرات على هاتفك حتى يقبلها Nexus.',
        )}
      />
      <ErrorBox error={error || pending.error} />
      <Button title={t('Sync now', 'مزامنة الآن')} onPress={sync} busy={busy} />
      {pending.data?.length ? (
        pending.data.map((p: any) => (
          <Card key={p.id}>
            <Title>{p.operation.record?.title ?? p.operation.recordId}</Title>
            <Tag text={p.status} />
            <Body style={{ marginTop: 12 }}>{p.operation.record?.content}</Body>
            {p.status !== 'pending' && (
              <>
                <Body muted style={{ marginTop: 12 }}>
                  {t(
                    'This change needs review. Save your version as a separate record to preserve both versions.',
                    'يحتاج هذا التغيير للمراجعة. احفظ نسختك كسجل منفصل للاحتفاظ بالنسختين.',
                  )}
                </Body>
                <Button
                  title={t('Keep both versions', 'احتفظ بالنسختين')}
                  secondary
                  onPress={() => retainAsNew(p)}
                />
              </>
            )}
          </Card>
        ))
      ) : (
        <Card>
          <Title>{t('Everything is in sync.', 'كل شيء متزامن.')}</Title>
          <Body muted>
            {t('No pending record changes.', 'لا توجد تغييرات معلقة.')}
          </Body>
        </Card>
      )}
    </Page>
  );
}
