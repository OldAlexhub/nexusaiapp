import React,{useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Pressable} from 'react-native';
import {Page,Heading,Input,Body,Title,Card,ErrorBox,useT} from './ui';
import {read} from './services';
import {openCompanionThread} from './companion';
export function SearchScreen({navigation}:any){
 const t=useT(),[term,setTerm]=useState(''),[error,setError]=useState<any>(null),q=useQuery({queryKey:['global-search',term],queryFn:()=>read('/product/search?q='+encodeURIComponent(term)),enabled:term.trim().length>1});
 async function open(item:any){try{if(item.type==='memory')navigation.navigate('MemoryDetail',{id:item.id});else if(item.type==='conversation')navigation.navigate('ConversationDetail',{id:item.id,partId:item.partId});else if(item.type==='report')navigation.navigate('Reports',{id:item.id});else if(item.type==='chat'){await openCompanionThread(item.id);navigation.navigate('Main',{screen:'Companion'});}else navigation.navigate('SavedDetail',{id:item.id});}catch(e){setError(e);}}
 return <Page><Heading title={t('Find what matters.','اعثر على ما يهمك.')} subtitle={t('Search conversations, memories, commitments, chats and reports.','ابحث في المحادثات والذكريات والالتزامات والدردشات والتقارير.')}/><Input label={t('Search your history','ابحث في سجلك')} value={term} onChangeText={setTerm}/><ErrorBox error={error||q.error}/>{q.isFetching&&<Body muted>{t('Searching…','جارٍ البحث…')}</Body>}{q.data?.results.map((item:any)=><Pressable key={item.type+item.id} onPress={()=>open(item)}><Card><Body muted>{item.type}</Body><Title>{item.title}</Title>{item.content&&<Body>{item.content.slice(0,250)}</Body>}</Card></Pressable>)}{q.data&&!q.data.results.length&&<Body muted>{t('No matching evidence was found. Try another phrase or search the conversation timeline.','لم يُعثر على دليل مطابق. جرّب عبارة أخرى أو ابحث في سجل المحادثات.')}</Body>}</Page>;
}
