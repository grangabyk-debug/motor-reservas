"use client"
import {useEffect,useState} from "react"
import {readSetupData,readSetupSessionId} from "./setupData"
import {setupChecklist,setupProgress,shouldShowSetupReminder,setupReminderKey} from "./setupProgress.mjs"
import s from "./setupReminder.module.css"

export default function SetupReminder({propertyId,userId,view,onNavigate}){
  const [progress,setProgress]=useState(null)
  const [hover,setHover]=useState(false)
  const [focused,setFocused]=useState(false)

  useEffect(()=>{
    if(view!=="dashboard"){
      setProgress(null)
      setHover(false)
      setFocused(false)
      return
    }
    let alive=true
    async function start(){
      const id=await readSetupSessionId()
      if(!alive)return
      const key=setupReminderKey(userId,propertyId,id)
      const last="hl:pms:last-setup:"+userId+":"+propertyId
      function seen(){
        if(!key)return false
        try{if(sessionStorage.getItem(key)==="1")return true}catch{}
        try{return localStorage.getItem(last)===id}catch{return false}
      }
      if(seen())return
      const next=setupProgress(setupChecklist(await readSetupData(propertyId)))
      if(!alive||!shouldShowSetupReminder({progress:next,seen:seen(),view}))return
      if(key){
        try{sessionStorage.setItem(key,"1")}catch{}
        try{localStorage.setItem(last,id)}catch{}
      }
      setProgress(next)
    }
    start().catch(()=>{/* El aviso es opcional si falla la lectura. */})
    return ()=>{alive=false}
  },[propertyId,userId,view])

  useEffect(()=>{
    if(!progress||hover||focused)return
    const timer=setTimeout(()=>setProgress(null),8000)
    return ()=>clearTimeout(timer)
  },[progress,hover,focused])

  if(view!=="dashboard"||!progress)return null
  const ratesOnly=progress.pending.length===1&&progress.pending[0].id==="rates"
  const close=()=>setProgress(null)
  return <aside className={s.notice} aria-label="Puesta en marcha pendiente"
    onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)}
    onFocus={()=>setFocused(true)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false)}}
    onKeyDown={e=>{if(e.key==="Escape")close()}}>
    <div role="status">
      <strong>{ratesOnly?"Ampliá tu calendario de tarifas":"Prepará tu hotel"}</strong>
      <p>{progress.done} de {progress.total} pasos completos · {progress.pending[0].title}</p>
    </div>
    <button type="button" className={s.close} aria-label="Cerrar aviso" onClick={close}>×</button>
    <button type="button" className={s.action} onClick={()=>{close();onNavigate("onboarding")}}>
      {ratesOnly?"Ampliar calendario":"Continuar configuración"} <span aria-hidden="true">→</span>
    </button>
  </aside>
}
