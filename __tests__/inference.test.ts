jest.mock('react-native',()=>({AppState:{currentState:'active'}}));
jest.mock('../src/native',()=>{
 const values=new Map();return {Native:{chatAccounts:jest.fn(),chatModels:jest.fn(),chatInfer:jest.fn(),chatCancel:jest.fn()},nativeEvents:{addListener:jest.fn(()=>({remove:jest.fn()}))},cached:jest.fn(async(k:string)=>values.get(k)??null),saveCache:jest.fn(async(k:string,v:any)=>values.set(k,v))};
});
jest.mock('../src/companion',()=>({useCompanion:{getState:()=>({items:[]}),setState:jest.fn()},refreshCompanion:jest.fn(async()=>{})}));
jest.mock('../src/services',()=>{class ApiError extends Error{status:number;constructor(code:number,message:string){super(message);this.status=code;}}return {request:jest.fn(),ApiError};});
import {Native,cached,saveCache} from '../src/native';
import {request,ApiError} from '../src/services';
import {useApp} from '../src/state';
import {processAI} from '../src/inference';
const req=request as jest.Mock;
beforeEach(async()=>{
 jest.clearAllMocks();useApp.setState({session:{baseUrl:'https://example.test',token:'synthetic-app-session',ownerId:'test-owner',name:'QA'}});
 (Native.chatAccounts as jest.Mock).mockResolvedValue(JSON.stringify({accounts:[{clientId:'test-account',active:true,authorized:true}]}));
 (Native.chatModels as jest.Mock).mockResolvedValue(JSON.stringify({models:[{slug:'account-visible-model',visibility:'list'}]}));
 (Native.chatInfer as jest.Mock).mockResolvedValue(JSON.stringify({completed:true,text:'Evidence-based test response',toolCalls:[],citations:[]}));
 await saveCache('chatgpt-usage-safety:test-account',null);await saveCache('ai-completion:test-owner',null);
 req.mockResolvedValue({job:null});
});
test('Automatic inference stays off until account usage controls have been confirmed',async()=>{
 await processAI();expect(Native.chatInfer).not.toHaveBeenCalled();expect(req).not.toHaveBeenCalled();
 await saveCache('chatgpt-usage-safety:test-account',{creditUseDisabled:true});await processAI();expect(req).toHaveBeenCalledWith('/ai/work/claim',{});
});
test('The completion is persisted before network delivery and reused after a lost acknowledgement',async()=>{
 await saveCache('chatgpt-usage-safety:test-account',{creditUseDisabled:true});let claimed=false;
 req.mockImplementation(async(path:string)=>{
  if(path==='/ai/work/claim'&&!claimed){claimed=true;return {job:{id:'job-1',kind:'chat',targetId:'run-1',leaseToken:'lease-1'},request:{instructions:'Use supplied evidence',input:[{role:'user',content:'Test question'}],tools:[]}};}
  if(path==='/ai/work/job-1/result'){expect(await cached('ai-completion:test-owner')).not.toBeNull();throw new Error('Connection lost after delivery');}
  return {job:null};
 });
 await processAI();expect(Native.chatInfer).toHaveBeenCalledTimes(1);expect(await cached('ai-completion:test-owner')).not.toBeNull();
 req.mockImplementation(async(path:string)=>path.endsWith('/result')?{ok:true,duplicate:true}:{job:null});await processAI();
 expect(Native.chatInfer).toHaveBeenCalledTimes(1);expect(await cached('ai-completion:test-owner')).toBeNull();
 expect(JSON.parse((Native.chatInfer as jest.Mock).mock.calls[0][0]).model).toBe('account-visible-model');
});
test('Invalid or stale saved output cannot block every later request or be applied to a new lease',async()=>{
 await saveCache('chatgpt-usage-safety:test-account',{creditUseDisabled:true});await saveCache('ai-completion:test-owner',{job:{id:'invalid',leaseToken:'old'},result:{text:'invalid',leaseToken:'old'}});
 req.mockImplementation(async(path:string)=>{if(path.endsWith('/result'))throw new ApiError(422,'Unsupported evidence');return {job:null};});
 await processAI();expect(await cached('ai-completion:test-owner')).toBeNull();expect(req).toHaveBeenCalledWith('/ai/work/invalid/fail',{leaseToken:'old',reason:'invalid_output'});expect(Native.chatInfer).not.toHaveBeenCalled();
});
test('Missing authorization never starts model generation or falls back to an API key provider',async()=>{
 (Native.chatAccounts as jest.Mock).mockResolvedValue('{"accounts":[]}');await saveCache('chatgpt-usage-safety:test-account',{creditUseDisabled:true});await processAI();expect(Native.chatInfer).not.toHaveBeenCalled();expect(req).not.toHaveBeenCalled();
});
