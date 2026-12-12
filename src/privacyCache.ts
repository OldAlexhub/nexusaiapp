import {Native,cached,saveCache} from './native';
const listeners=new Set<()=>void>();
let work=Promise.resolve();
let generation=0;
export function privacyGeneration(){return generation;}
export function cacheReadIfCurrent(key:string,value:unknown,expected:number){
 const next=work.then(async()=>{if(expected!==generation)return false;await saveCache(key,value);return true;});
 work=next.then(()=>{},()=>{});return next;
}
export function onPrivacyChange(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener);};}
export function checkPrivacyRevision(revision:string|null){
 if(!revision||!/^\d+$/.test(revision))return Promise.resolve(true);
 const next=work.then(async()=>{
  const previous=await cached<string>('privacy-revision');
  // Responses can arrive out of order. Never roll a newer revision backwards.
  if(previous!==null&&BigInt(previous)>=BigInt(revision))return BigInt(previous)===BigInt(revision);
  generation++;
  await Native.clearReadCache();
  await saveCache('privacy-revision',revision);
  for(const listener of listeners)listener();
  return true;
 });
 work=next.then(()=>{},()=>{});return next;
}
