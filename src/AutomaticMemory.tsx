import React from 'react';
import {useQuery} from '@tanstack/react-query';
import {memoryAutomationSchema, memoryAutomationCopy} from '../shared/core/product';
import {read} from './services';
import {Card, Title, Body, Button, ErrorBox, useT} from './ui';

export function AutomaticMemory({navigation}: any) {
  const t = useT();
  const q = useQuery({queryKey:['memory-automation'], queryFn:async()=>memoryAutomationSchema.parse(await read('/product/memory-automation')), refetchInterval:15000});
  const status = q.data, copy = status && memoryAutomationCopy[status.state];
  return <Card>
    <Title>{copy ? t(copy.title[0],copy.title[1]) : t('Automatic memory','الذاكرة التلقائية')}</Title>
    <Body muted>{copy ? t(copy.body[0],copy.body[1]) : t('Checking memory processing…','جارٍ التحقق من معالجة الذاكرة…')}</Body>
    <ErrorBox error={q.error}/>
    {status && <Body muted>{t('Saved automatically','حُفظت تلقائيًا')}: {status.savedMemories}{status.pendingConversations > 0 ? ` · ${t('Conversations waiting','محادثات قيد المعالجة')}: ${status.pendingConversations}` : ''}</Body>}
    {status && !status.recallEnabled && status.state !== 'privacy' && <Body muted>{t('Using saved memories in Ask is off in Settings.','استخدام الذكريات المحفوظة في المحادثات متوقف في الإعدادات.')}</Body>}
    {status && ['paused','privacy','waiting'].includes(status.state) && <Button secondary title={t('Processing settings','إعدادات المعالجة')} onPress={()=>navigation.navigate('Settings')}/>}
  </Card>;
}
