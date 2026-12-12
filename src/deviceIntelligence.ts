import {PermissionsAndroid} from 'react-native';
import {Native} from './native';
import {read,request} from './services';
let active:Promise<void>|null=null,lastCalendar=0,lastSync=0;
export async function calendarPermission(){
 const permission=PermissionsAndroid.PERMISSIONS.READ_CALENDAR;
 return await PermissionsAndroid.check(permission)||await PermissionsAndroid.request(permission)===PermissionsAndroid.RESULTS.GRANTED;
}
export function syncDeviceIntelligence(force=false){
 if(active)return active;
 if(!force&&Date.now()-lastSync<30000)return Promise.resolve();
 lastSync=Date.now();
 active=(async()=>{
  const settings=await read('/settings');
  if(Native.widgetInfo && JSON.parse(await Native.widgetInfo()).installed){
   await Promise.all([read('/product/today'),read('/product/memory-automation')]);
  }
  if(settings.preferences.calendarSync&&(force||Date.now()-lastCalendar>900000)&&Native.calendarSnapshot){
   if(await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_CALENDAR)){
    await request('/calendar/sync',JSON.parse(await Native.calendarSnapshot()));lastCalendar=Date.now();
   }
  }
  if(Native.watchRequests){
   for(const message of JSON.parse(await Native.watchRequests())){
    await request('/product/watch/requests',message);await Native.watchAck(message.id);
   }
   await Native.watchPublish(JSON.stringify(await read('/product/watch')));
  }
 })().finally(()=>{active=null;});return active;
}
