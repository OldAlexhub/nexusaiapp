import React from 'react';
import {Text,View,ScrollView,Linking} from 'react-native';
import {markdownBlocks,inlineMarkdown} from '../shared/core/markdown';
import {useColors} from './ui';
export function Markdown({text}:{text:string}){
 const c=useColors(),inline=(text:string)=>inlineMarkdown(text).map((v,i)=><Text key={i} style={{fontWeight:v.kind==='bold'?'700':'400',fontFamily:v.kind==='code'?'monospace':undefined,color:v.kind==='link'?c.primary:c.text}} onPress={v.url?()=>{void Linking.openURL(v.url!);}:undefined}>{v.text}</Text>);
 return <View style={{gap:10}}>{markdownBlocks(text).map((b,i)=>b.kind==='code'?<ScrollView key={i} horizontal style={{backgroundColor:c.surface,borderRadius:12}}><Text selectable style={{fontFamily:'monospace',color:c.text,padding:14,fontSize:14,lineHeight:22,writingDirection:'ltr'}}>{b.text}</Text></ScrollView>:b.kind==='table'?<ScrollView horizontal key={i}><View>{b.rows!.map((row,j)=><View key={j} style={{flexDirection:'row',backgroundColor:j===0?c.soft:c.surface}}>{row.map((cell,k)=><Text selectable key={k} style={{width:180,padding:12,color:c.text,fontSize:14,lineHeight:22,borderWidth:0.5,borderColor:c.border,fontWeight:j===0?'700':'400'}}>{inline(cell)}</Text>)}</View>)}</View></ScrollView>:<Text selectable key={i} style={{color:c.text,fontSize:b.kind==='heading'?20:16,lineHeight:b.kind==='heading'?29:26,fontWeight:b.kind==='heading'?'700':'400',...(b.kind==='quote'?{borderLeftWidth:3,borderColor:c.primary,paddingLeft:14}:{} )}}>{inline(b.text)}</Text>)}</View>;
}
