const mockValues=new Map<string,any>();
jest.mock('../src/native',()=>({Native:{clearReadCache:jest.fn(async()=>true)},cached:jest.fn(async(key:string)=>mockValues.get(key)??null),saveCache:jest.fn(async(key:string,value:any)=>{mockValues.set(key,value);})}));
import {Native} from '../src/native';
import {checkPrivacyRevision,onPrivacyChange,privacyGeneration,cacheReadIfCurrent} from '../src/privacyCache';
test('Concurrent and out-of-order privacy revisions only clear read replicas once per new revision',async()=>{
 const changed=jest.fn(),remove=onPrivacyChange(changed);
 mockValues.set('companion-outbox',[{id:'unsent'}]);
 await Promise.all([checkPrivacyRevision('11'),checkPrivacyRevision('11'),checkPrivacyRevision('10')]);
 expect(Native.clearReadCache).toHaveBeenCalledTimes(1);expect(changed).toHaveBeenCalledTimes(1);
 expect(mockValues.get('privacy-revision')).toBe('11');expect(mockValues.get('companion-outbox')).toEqual([{id:'unsent'}]);
 await checkPrivacyRevision('12');expect(Native.clearReadCache).toHaveBeenCalledTimes(2);remove();
});
test('A read started before deletion cannot repopulate the offline cache',async()=>{
 const before=privacyGeneration();
 await checkPrivacyRevision('13');
 expect(await checkPrivacyRevision('12')).toBe(false);
 expect(await cacheReadIfCurrent('/deleted',{text:'old private content'},before)).toBe(false);
 expect(mockValues.has('/deleted')).toBe(false);
 expect(await cacheReadIfCurrent('/current',{text:'current'},privacyGeneration())).toBe(true);
});
