import React,{useEffect,useState} from 'react';
import {View,Text,Pressable} from 'react-native';
import {Pause,Play,Square,RotateCcw,RotateCw} from 'lucide-react-native';
import {Native} from './native';
import {duration,stopPlaying} from './recorder';
import {useColors,useT} from './ui';
export function PlaybackBar(){
 const c=useColors(),t=useT(),[state,setState]=useState<any>(null);
 async function refresh(){try{setState(JSON.parse(await Native.playbackStatus()));}catch{}}
 useEffect(()=>{void refresh();const timer=setInterval(()=>void refresh(),500);return()=>clearInterval(timer);},[]);
 if(!state?.id)return null;
 const controls=[{label:t('Back 15 seconds','رجوع ١٥ ثانية'),Icon:RotateCcw,action:()=>Native.seekPlayback(state.positionMs-15000)},{label:state.playing?t('Pause playback','إيقاف التشغيل مؤقتاً'):t('Resume playback','استئناف التشغيل'),Icon:state.playing?Pause:Play,action:()=>Native.pausePlayback(state.playing)},{label:t('Forward 15 seconds','تقدم ١٥ ثانية'),Icon:RotateCw,action:()=>Native.seekPlayback(state.positionMs+15000)},{label:t('Stop playback','إيقاف التشغيل'),Icon:Square,action:stopPlaying}];
 return <View style={{backgroundColor:c.soft,paddingHorizontal:16,paddingVertical:8,borderTopColor:c.border,borderTopWidth:1}}><Text style={{color:c.muted,fontSize:12}}>{t('Audio playback · phone mic paused','تشغيل الصوت · ميكروفون الهاتف متوقف مؤقتاً')}</Text><View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap'}}><Text style={{color:c.text,flexGrow:1,fontVariant:['tabular-nums']}}>{duration(state.positionMs)} / {duration(state.durationMs)}</Text>{controls.map(({label,Icon,action})=><Pressable key={label} accessibilityRole="button" accessibilityLabel={label} style={{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}} onPress={async()=>{try{await action();await refresh();}catch{}}}><Icon size={19} color={c.primary}/></Pressable>)}</View></View>;
}
