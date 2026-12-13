"use client"
import{useEffect,useRef}from"react"
import{playNotificationSound,unlockSound}from"../pms-next/components/system/notificationSound"
import{adminRingDue}from"./adminAlertPolicy.mjs"

// Separate scope from every hotel; shared reception tone, enabled by default.
const SCOPE="platform-admin"
export function useAdminPrioritySound({enabled,pending,notice,urgentNotice}){
 const latest=useRef({enabled,pending}),state=useRef({last:null,busy:false,epoch:0}),seen=useRef({notice:null,urgentNotice:null})
 async function ring(force=false){
  const s=state.current,epoch=s.epoch,now=Date.now()
  if(s.busy||!adminRingDue({...latest.current,last:s.last,now,force}))return
  s.busy=true
  try{
   const played=await playNotificationSound(SCOPE,{kind:"urgent"})
   if(s.epoch===epoch&&played&&latest.current.enabled&&latest.current.pending>0)s.last=Date.now()
  }finally{if(s.epoch===epoch)s.busy=false}
 }
 useEffect(()=>{
  latest.current={enabled,pending}
  const fresh=Boolean(notice&&notice!==seen.current.notice||urgentNotice&&urgentNotice!==seen.current.urgentNotice)
  seen.current={notice,urgentNotice}
  if(!enabled||!pending){state.current.last=null;state.current.epoch++;state.current.busy=false;return}
  void ring(fresh)
 },[enabled,pending,notice,urgentNotice])
 useEffect(()=>{
  if(!enabled)return
  let active=true
  const gesture=async()=>{if(await unlockSound()&&active)void ring()}
  const resume=()=>{void ring()}
  const interval=window.setInterval(resume,15000)
  window.addEventListener("pointerdown",gesture,true)
  window.addEventListener("keydown",gesture,true)
  window.addEventListener("focus",resume)
  document.addEventListener("visibilitychange",resume)
  return()=>{active=false;window.clearInterval(interval);window.removeEventListener("pointerdown",gesture,true);window.removeEventListener("keydown",gesture,true);window.removeEventListener("focus",resume);document.removeEventListener("visibilitychange",resume);latest.current.enabled=false;state.current.epoch++;state.current.busy=false}
 },[enabled])
}
