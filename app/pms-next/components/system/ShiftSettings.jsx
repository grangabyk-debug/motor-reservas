"use client"
import {useEffect,useState} from "react"
import {activeShift,deviceNotice,shiftHours,shiftLabels} from "./shiftAlerts.mjs"
import s from "./pms-notification-center.module.css"

const scope="/pms-shift-alerts/"
const key=(pid,uid)=>"hl:shift:v1:"+pid+":"+uid
function existing(pid,uid){
 try{
  const item=JSON.parse(localStorage.getItem(key(pid,uid)))
  if(activeShift(item))return item
  if(item)localStorage.removeItem(key(pid,uid))
 }catch{}
 return null
}
const supported=()=>typeof window!=="undefined"&&window.isSecureContext&&"Notification" in window&&"serviceWorker" in navigator&&"showNotification" in ServiceWorkerRegistration.prototype
async function worker(){
 const reg=await navigator.serviceWorker.getRegistration(scope)
 if(reg?.scope===new URL(scope,location.origin).href&&reg.active)return reg
 const next=await navigator.serviceWorker.register("/pms-shift-worker.js",{scope})
 const installing=next.installing||next.waiting
 if(!next.active&&installing)await new Promise((resolve,reject)=>{
  const timer=setTimeout(reject,7000)
  function done(){
   if(!["activated","redundant"].includes(installing.state))return
   clearTimeout(timer);installing.removeEventListener("statechange",done)
   if(installing.state==="activated")resolve()
   else reject()
  }
  installing.addEventListener("statechange",done);done()
 })
 if(!next.active)throw Error()
 return next
}
export async function announceShift(pid,uid,items){
 if(!pid||!uid||!document.hidden||!supported()||Notification.permission!=="granted")return
 const shift=existing(pid,uid)
 if(!shift)return
 const notices=items.map(item=>deviceNotice(item,shift,pid)).filter(Boolean)
 if(!notices.length)return
 const reg=await worker()
 for(const {title,options} of notices){
  if(!document.hidden||existing(pid,uid)?.start!==shift.start)return
  await reg.showNotification(title,options)
 }
}
export default function ShiftSettings({pid,uid}){
 const [shift,set]=useState(null),[hours,duration]=useState(8),[warning,warn]=useState(""),[busy,lock]=useState(false)
 const [options,change]=useState({booked:true,cancelled:true,ready:true})
 useEffect(()=>{
  const read=()=>set(existing(pid,uid))
  read();window.addEventListener("storage",read);window.addEventListener("focus",read)
  const timer=setInterval(read,30000)
  return()=>{clearInterval(timer);window.removeEventListener("storage",read);window.removeEventListener("focus",read)}
 },[pid,uid])
 async function toggle(){
  if(busy||!pid||!uid)return
  lock(true);warn("")
  try{
   if(shift){
    localStorage.removeItem(key(pid,uid));set(null)
    const reg=await navigator.serviceWorker.getRegistration(scope)
    if(reg?.scope===new URL(scope,location.origin).href){
     for(const n of await reg.getNotifications())if(n.data?.property===pid)n.close()
    }
    return
   }
   if(!supported()){warn("Este dispositivo no admite avisos del navegador. Usá la campana del PMS.");return}
   const permission=Notification.permission==="default"?await Notification.requestPermission():Notification.permission
   if(permission!=="granted"){warn("Permití las notificaciones del sitio en el navegador para iniciar el turno.");return}
   await worker()
   const start=Date.now(),next={...options,start,end:start+hours*3600000}
   localStorage.setItem(key(pid,uid),JSON.stringify(next));set(next)
  }catch{warn("No se pudo actualizar el turno en este dispositivo. Revisá los permisos del navegador.")}
  finally{lock(false)}
 }
 return <section className={s.settingsCard} aria-label="Avisos de turno">
  <b>Avisos de turno</b>
  <small>Recibí avisos en este dispositivo con el PMS abierto en segundo plano. Si lo cerrás o el sistema lo suspende, revisá la campana al volver. No se muestran nombres.</small>
  {shift?<p role="status">Hasta {new Date(shift.end).toLocaleString("es-AR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})} · Hora de este dispositivo</p>:
  <label className={s.settingsField}>Duración<select disabled={busy} value={hours} onChange={e=>duration(Number(e.target.value))}>{shiftHours.map(h=><option key={h} value={h}>{h} horas</option>)}</select></label>}
  <div className={s.choices}>{Object.entries(shiftLabels).map(([id,name])=><label key={id}><input type="checkbox" disabled={!!shift||busy} checked={!!(shift||options)[id]} onChange={e=>change({...options,[id]:e.target.checked})}/>{name}</label>)}</div>
  {warning&&<small role="alert">{warning}</small>}
  <button type="button" className={s.testSound} disabled={busy||!uid||!pid||(!shift&&!Object.values(options).some(Boolean))} onClick={toggle}>{busy?"Actualizando…":shift?"Finalizar avisos":"Iniciar avisos de turno"}</button>
 </section>
}
