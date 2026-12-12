import React,{useState} from 'react';
import {useInfiniteQuery,useQueryClient} from '@tanstack/react-query';
import {Body,Button,Card,Input,Title,ErrorBox,useT} from './ui';
import {read,request} from './services';
export function ConversationBoundaries({conversation:d,navigation}:any){
 const t=useT(),cache=useQueryClient(),[mode,setMode]=useState(''),[term,setTerm]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState<any>(null);
 const q=useInfiniteQuery({queryKey:['merge-candidates',term],initialPageParam:0,queryFn:({pageParam})=>read('/product/conversations?offset='+pageParam+'&q='+encodeURIComponent(term)),getNextPageParam:(p:any)=>p.nextOffset??undefined,enabled:mode==='merge'});
 async function apply(path:string,body:any){setBusy(true);try{const result=await request('/product/conversations/'+d.id+path,{version:d.version,...body});await cache.invalidateQueries();setMode('');if(path==='/split')navigation.replace('ConversationDetail',{id:result.id});}catch(e){setError(e);}finally{setBusy(false);}}
 if(d.status!=='closed'||d.excluded)return null;
 return <><Button secondary title={t('Merge conversations','دمج المحادثات')} onPress={()=>setMode(mode==='merge'?'':'merge')}/>{d.parts.length>1&&<Button secondary title={t('Split conversation','تقسيم المحادثة')} onPress={()=>setMode(mode==='split'?'':'split')}/>}
 {mode&&<Card><Title>{mode==='merge'?t('Choose a conversation','اختر محادثة'):t('Start a new conversation here','ابدأ محادثة جديدة هنا')}</Title><Body muted>{t('Original audio and transcript sections stay together. Summaries will be analyzed again.','يبقى الصوت الأصلي مع أقسام النص. ستُعاد معالجة الملخصات.')}</Body><ErrorBox error={error||q.error}/>
 {mode==='merge'?<><Input label={t('Search conversations','ابحث في المحادثات')} value={term} onChangeText={setTerm}/>{q.data?.pages.flatMap(p=>p.items).filter((v:any)=>v.id!==d.id&&v.status==='closed'&&!v.excluded&&v.classification===d.classification).map((v:any)=><Button key={v.id} secondary busy={busy} title={(v.title_override||v.report?.title||t('Conversation','محادثة'))+' · '+new Date(v.started_at).toLocaleString()} onPress={()=>apply('/merge',{otherId:v.id,otherVersion:v.version})}/>)}{q.hasNextPage&&<Button secondary title={t('Load more','تحميل المزيد')} onPress={()=>q.fetchNextPage()}/>}</>:d.parts.slice(1).map((p:any)=><Button key={p.id} secondary busy={busy} title={new Date(p.started_at).toLocaleString()+' · '+p.text.slice(0,100)} onPress={()=>apply('/split',{beforePartId:p.id})}/>)}
 <Button secondary title={t('Cancel','إلغاء')} onPress={()=>setMode('')}/></Card>}</>;
}
