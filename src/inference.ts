import {AppState} from 'react-native';
import {registerAIWake} from './aiWake';
import {Native,nativeEvents,cached,saveCache} from './native';
import {request,ApiError} from './services';
import {useApp} from './state';
import {useCompanion,refreshCompanion} from './companion';
let active:Promise<void>|null=null;
let currentJob:any=null;
let modelCache:{clientId:string;at:number;model:string}|null=null;
export async function connectedAccount(){const data=JSON.parse(await Native.chatAccounts());return data.accounts?.find((a:any)=>a.active&&a.authorized)??null;}
export async function accountModel(){
 const account=await connectedAccount();if(!account)throw new Error('Connect ChatGPT in Settings.');
 if(modelCache && modelCache.clientId===account.clientId&&Date.now()-modelCache.at<600000)return modelCache.model;
 const catalog=JSON.parse(await Native.chatModels()),models=(catalog.models??[]).filter((m:any)=>m.visibility==='list'&&m.slug);
 if(!models.length)throw new Error('No supported models are available for this account.');
 const choice=await cached<string>('chatgpt-model:'+account.clientId),model=models.find((m:any)=>m.slug===choice)?.slug??models[0].slug;
 modelCache={clientId:account.clientId,at:Date.now(),model};return model;
}
export async function cancelInference(){Native.chatCancel();if(currentJob)await request(`/ai/work/${currentJob.id}/cancel`,{});}
export function processAI(background=false){
 if(active)return active;
 active=(async()=>{
  if(!useApp.getState().session||(!background&&AppState.currentState!=='active'))return;
  const account=await connectedAccount().catch(()=>null);useCompanion.setState({authorized:!!account});if(!account)return;
  const safety=await cached<any>('chatgpt-usage-safety:'+account.clientId);if(!safety?.creditUseDisabled)return;
  const model=await accountModel(),owner=useApp.getState().session!.ownerId,receiptKey='ai-completion:'+owner;
  const saved=await cached<any>(receiptKey);
  if(saved){try{await request(`/ai/work/${saved.job.id}/result`,saved.result);await saveCache(receiptKey,null);}catch(e){if(!(e instanceof ApiError&&[403,404,409,422].includes(e.status)))return;await saveCache(receiptKey,null);if(e.status===422||e.status===403)await request(`/ai/work/${saved.job.id}/fail`,{leaseToken:saved.job.leaseToken,reason:e.status===422?'invalid_output':'restricted'}).catch(()=>{});}}
  const until=Date.now()+(background?180000:300000);
  for(let count=0;count<(background?1:4)&&Date.now()<until&&(background||AppState.currentState==='active');count++){
   const claim=await request('/ai/work/claim',{});if(!claim.job)break;
   const {job}=claim;currentJob=job;let partial='',lastStream=0,cancelled=false;
   const prior=await cached<any>(receiptKey);
   const sub=nativeEvents?.addListener('NexusChatDelta',(raw:any)=>{try{const e=JSON.parse(String(raw));if(e.requestId!==job.id)return;partial+=e.delta;
    if(job.kind==='chat'&&useCompanion.getState().items.some(r=>r.id===job.targetId))useCompanion.setState({activeId:job.targetId,partial,phase:'Thinking'});
    if(Date.now()-lastStream>3000){lastStream=Date.now();void request(`/ai/work/${job.id}/heartbeat`,{leaseToken:job.leaseToken,...(job.kind==='chat'?{partial}:{})}).catch(e=>{if(e instanceof ApiError&&e.status===409){cancelled=true;Native.chatCancel();}});}
   }catch{/* malformed native events cannot become content */}});
   const timer=setInterval(()=>{void request(`/ai/work/${job.id}/heartbeat`,{leaseToken:job.leaseToken}).catch(e=>{if(e instanceof ApiError&&e.status===409){cancelled=true;Native.chatCancel();}});},30000);
   try{
    let result:any;
    if(prior?.job.id===job.id)result={...prior.result,leaseToken:job.leaseToken};
    else{
     const input=[...claim.request.input];let finished:any=null;
     for(let round=0;round<6;round++){
      const output=JSON.parse(await Native.chatInfer(JSON.stringify({...claim.request,input,model}),job.id));
      if(!output.completed)throw new Error('The response was interrupted.');
      const calls=output.toolCalls??[],consults=calls.filter((c:any)=>c.tool==='consult_nexus'),writes=calls.filter((c:any)=>c.tool==='organize_life');
      if(consults.length&&writes.length)throw new Error('Gather sources before proposing changes.');
      if(writes.length>1)throw new Error('Only one organized result is allowed.');
      if(consults.length){input.push(...output.output);for(const call of consults){const facts=await request(`/companion/runs/${job.targetId}/consult`,call.parameters);input.push({type:'function_call_output',call_id:call.callId,output:JSON.stringify(facts)});}continue;}
      finished={leaseToken:job.leaseToken,text:output.text,...(writes.length?{work:writes[0].parameters}:{}),citations:output.citations??[],webSearched:output.webSearched===true};break;
     }
     if(!finished)throw new Error('The request needs a more focused question.');result=finished;
    }
    if(cancelled)throw new Error('Cancelled');
    await saveCache(receiptKey,{job,result});
    await request(`/ai/work/${job.id}/result`,result);await saveCache(receiptKey,null);
   }catch(e:any){
    if(!cancelled){const reason=/authoriz|sign in|connect chatgpt/i.test(e.message)?'authorization':/limit|429/i.test(e.message)?'usage_limit':e instanceof ApiError&&e.status===422?'invalid_output':'interrupted';await request(`/ai/work/${job.id}/fail`,{leaseToken:job.leaseToken,reason}).catch(()=>{});}
    break;
   }finally{clearInterval(timer);sub?.remove();currentJob=null;useCompanion.setState({partial:'',activeId:'',phase:''});await refreshCompanion();}
  }
 })().catch(()=>{/* Server keeps queued work; offline work resumes on the next permitted wake. */}).finally(()=>{active=null;});return active;
}
registerAIWake(()=>{void processAI();});
