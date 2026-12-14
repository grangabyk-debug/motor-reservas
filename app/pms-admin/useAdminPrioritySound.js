"use client"
import{useEffect,useRef,useState}from"react"
import{normalizeAdminSound,adminSoundKey,adminSeenKey,collectAdminEvents,consumeAdminEvents}from"./adminAlertPolicy.mjs"
import{playAdminAudio,unlockAdminAudio}from"./adminNotificationAudio"
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{}}
export function useAdminPrioritySound({userId,notice,urgentNotice}){
 const[stored,setStored]=useState(null),seen=useRef([]),queued=useRef(null),latest=useRef(null)
 const pref=stored?.userId===userId?stored.pref:null;latest.current=pref
 useEffect(()=>{if(!userId)return;seen.current=read(adminSeenKey(userId),[]);queued.current=null;const sync=()=>setStored({userId,pref:normalizeAdminSound(read(adminSoundKey(userId),null))});sync();const changed=e=>{if(e.key===adminSoundKey(userId))sync()};window.addEventListener("storage",changed);return()=>{window.removeEventListener("storage",changed);queued.current=null}},[userId])
 function change(patch){if(!userId||!pref)return;const next=normalizeAdminSound({...pref,...patch});latest.current=next;write(adminSoundKey(userId),next);setStored({userId,pref:next});if(!next.enabled)queued.current=null}
 useEffect(()=>{if(!userId||!pref)return;const events=collectAdminEvents(notice,urgentNotice);if(!events.length)return;const persisted=read(adminSeenKey(userId),[]),state=consumeAdminEvents([...seen.current,...(Array.isArray(persisted)?persisted:[])],events);seen.current=state.seen;write(adminSeenKey(userId),state.seen);if(!state.fresh.length||!pref.enabled)return;if(!playAdminAudio(pref))queued.current=Date.now()},[userId,pref,notice,urgentNotice])
 useEffect(()=>{if(!userId)return;let active=true;const gesture=async()=>{const ready=await unlockAdminAudio();if(!active||!ready)return;const time=queued.current;queued.current=null;if(time&&Date.now()-time<30000&&latest.current?.enabled)playAdminAudio(latest.current)};window.addEventListener("pointerdown",gesture,true);window.addEventListener("keydown",gesture,true);return()=>{active=false;window.removeEventListener("pointerdown",gesture,true);window.removeEventListener("keydown",gesture,true)}},[userId])
 async function preview(){queued.current=null;return Boolean(pref&&await unlockAdminAudio()&&playAdminAudio({...pref,volume:pref.volume||65}))}
 return{pref,change,preview}
}
