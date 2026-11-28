import React, { useState } from 'react';
import { Alert } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Native } from './native';
import { read } from './services';
import { Card, Title, Body, Button, useT } from './ui';
export function MeetingAudio({ id }: { id: string }) {
  const t = useT(),
    cache = useQueryClient(),
    [busy, setBusy] = useState(false),
    q = useQuery({
      queryKey: ['meeting-audio', id],
      queryFn: () => read(`/meetings/${id}/audio`),
    });
  return (
    <Card>
      <Title>{t('Original audio', 'الصوت الأصلي')}</Title>
      <Body muted>
        {t(
          'Keep an exported MemoMind recording with this meeting, if available. Nexus stores it without recording or transcribing again.',
          'احفظ تسجيل MemoMind المُصدّر مع الاجتماع إن توفر. يحفظه Nexus دون تسجيل أو تفريغ جديد.',
        )}
      </Body>
      {q.data?.items.map((r: any) => (
        <Body key={r.id}>
          {r.filename} · {(r.size_bytes / 1048576).toFixed(1)} MB
        </Body>
      ))}
      <Button
        secondary
        busy={busy}
        title={t('Retain exported audio', 'احفظ الصوت المُصدّر')}
        onPress={async () => {
          setBusy(true);
          try {
            await Native.attachMeetingAudio(id);
            cache.invalidateQueries({ queryKey: ['meeting-audio', id] });
          } catch (e: any) {
            Alert.alert('Audio', e.message);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Card>
  );
}
