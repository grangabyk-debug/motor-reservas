"use client"
import{useEffect,useRef}from"react"
import {announceShift} from "./ShiftSettings"
import{playNotificationSound,unlockSound}from"./notificationSound"

const important=item=>!item.read&&(item.reservationAlert||item.priority==="critical")
const announceable=item=>item.category||item.reservationAlert||item.kind==="ota"||item.kind==="withdrawal"||item.target==="maintenance"

export function useNotificationDelivery({propertyId,userId,items,loaded,sound,ready,onAction}){
  const latest=useRef({items,loaded,sound,ready,onAction}),clock=useRef({scope:"",known:new Set(),primed:false,last:0,played:false})
  useEffect(()=>{latest.current={items,loaded,sound,ready,onAction}},[items,loaded,sound,ready,onAction])
  useEffect(()=>{clock.current={scope:String(propertyId),known:new Set(),primed:false,last:0,played:false}},[propertyId,userId])
  async function ring(force=false){
    const state=clock.current,data=latest.current
    if(!propertyId||!data.loaded||!data.ready||!data.sound.enabled||!data.items.some(important))return
    if(!force&&Date.now()-state.last<data.sound.minutes*60000)return
    state.last=Date.now()
    const played=await playNotificationSound(propertyId,{kind:"urgent"})
    if(clock.current===state)state.played=played
  }
  useEffect(()=>{
    if(!loaded||!ready)return
    const state=clock.current,first=!state.primed
    const fresh=items.filter(item=>!item.read&&announceable(item)&&!state.known.has(item.id))
    for(const item of items)state.known.add(item.id)
    state.primed=true
    if(!items.some(important)){state.last=0;state.played=false}
    if(first){state.last=Date.now();state.played=true;return}
    if(!fresh.length)return
    announceShift(propertyId,userId,fresh).catch(()=>{})
    const critical=fresh.some(important),item=fresh.find(important)||fresh[0]
    if(critical)ring(true)
    else if(sound.enabled)playNotificationSound(propertyId,{kind:"info"})
    window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail:{tone:critical?"danger":"ota",title:fresh.length>1?`${fresh.length} novedades operativas`:item.title,message:item.detail,duration:16000,actionLabel:"Ver y marcar leída",onAction:()=>latest.current.onAction?.(item)}}))
  },[items,loaded,ready,propertyId,userId,sound.enabled])
  useEffect(()=>{
    if(!propertyId)return
    let cancelled=false
    const gesture=async()=>{const ok=await unlockSound();if(!cancelled&&ok&&!clock.current.played)ring(true)}
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible")ring()},15000)
    const resume=()=>{if(document.visibilityState==="visible")ring()}
    window.addEventListener("pointerdown",gesture,{capture:true});window.addEventListener("keydown",gesture,{capture:true});window.addEventListener("focus",resume);document.addEventListener("visibilitychange",resume)
    return()=>{cancelled=true;window.clearInterval(timer);window.removeEventListener("pointerdown",gesture,true);window.removeEventListener("keydown",gesture,true);window.removeEventListener("focus",resume);document.removeEventListener("visibilitychange",resume)}
  },[propertyId,userId])
}
