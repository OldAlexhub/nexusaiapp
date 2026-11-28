import { createGMPlugin } from './vendor/gm-plugin-web-sdk.esm.js';
const gm=createGMPlugin();
const field=document.querySelector('#briefing'),show=document.querySelector('#show'),close=document.querySelector('#close'),status=document.querySelector('#status');
let active=false,busy=false,generation=0,ended=false;
function controls(){show.disabled=!active||busy||!field.value.trim();close.disabled=!active||busy;}
field.addEventListener('input',()=>{document.querySelector('#counter').textContent=`${Array.from(field.value).length} / 160 characters`;controls();});
async function perform(action){const current=generation;busy=true;controls();try{await action();if(current!==generation)return;}catch(e){if(current===generation)status.textContent=`${e.code||'Unavailable'}: ${e.message||'Check your glasses connection and display permission, then retry.'}`;}finally{if(current===generation){busy=false;controls();}}}
show.addEventListener('click',()=>perform(async()=>{const current=generation;await gm.runtime.getCapabilities();await gm.display.createPage();if(current!==generation)return;await gm.display.updateText({id:1,x:24,y:28,width:552,height:270,border:0,radius:0,text:Array.from(field.value.trim()).slice(0,160).join('')});if(current===generation)status.textContent='Display command accepted. Check your glasses to confirm the briefing.';}));
close.addEventListener('click',()=>perform(async()=>{await gm.display.closePage();status.textContent='Briefing closed.';}));
gm.on('runtime.lifecycleChanged',({state})=>{generation++;busy=false;active=state==='running'&&!ended;controls();if(!active)status.textContent='Briefing paused. Return to MemoMind to continue.';});
window.addEventListener('pagehide',()=>{ended=true;active=false;generation++;field.value='';controls();gm.close();});
try{await gm.ready();await gm.runtime.getCapabilities();active=true;status.textContent='Ready. Paste a short briefing, then show it on your glasses.';controls();}catch(e){status.textContent=`${e.code||'Unavailable'}: ${e.message||'Open this plugin inside MemoMind or Studio.'}`;}
