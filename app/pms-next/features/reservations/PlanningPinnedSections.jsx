"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{MAX_PINNED_SECTIONS,normalizePinnedSections,togglePinnedSection,pinnedSectionsKey}from"./reservationPinnedSections.mjs"
import s from"./planningPinnedSections.module.css"

export default function PlanningPinnedSections({propertyId,tabs,section,onGo,disabled=false}){
 const[account,setAccount]=useState(null),[stored,setStored]=useState({key:null,pins:[]}),[open,setOpen]=useState(false),[error,setError]=useState("")
 const key=pinnedSectionsKey(account,propertyId)
 useEffect(()=>{let active=true;let revision=0;const setUser=user=>{if(active){setAccount(user?.id||null);setOpen(false)}};const{data:subscription}=supabase.auth.onAuthStateChange((_event,session)=>{revision++;setUser(session?.user)});const initial=revision;supabase.auth.getUser().then(({data,error})=>{if(active&&initial===revision)setUser(error?null:data?.user)}).catch(()=>{if(active&&initial===revision)setUser(null)});return()=>{active=false;subscription?.subscription?.unsubscribe()}},[])
 useEffect(()=>{setError("");setOpen(false);let pins=[];if(key)try{pins=normalizePinnedSections(JSON.parse(localStorage.getItem(key)||"[]"))}catch{setError("No se pudieron leer tus accesos guardados.")}setStored({key,pins})},[key])
 const ready=Boolean(key&&stored.key===key),pins=ready?stored.pins:[],available=new Map(tabs);
 function save(next){if(!ready)return;try{localStorage.setItem(key,JSON.stringify(next));setStored({key,pins:next});setError("")}catch{setError("No se pudieron guardar tus accesos en este navegador.")}}
 return <section className={s.root} aria-label="Accesos rápidos personales de la reserva"><div className={s.row}><strong>Accesos rápidos</strong>{pins.filter(id=>available.has(id)).map(id=><button type="button" key={id} aria-pressed={section===id} disabled={disabled} onClick={()=>onGo(id)}>{available.get(id)}</button>)}<button type="button" className={s.more} disabled={!ready} aria-label="Configurar accesos rápidos" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>···</button></div>{open&&<div className={s.panel} onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();setOpen(false)}}}><p>Fijá hasta tres secciones de la ficha. Se guardan para tu usuario y propiedad en este navegador.</p>{tabs.map(([id,label])=><div key={id} className={s.option}><button type="button" disabled={disabled} onClick={()=>{onGo(id);setOpen(false)}}>{label}</button><button type="button" aria-pressed={pins.includes(id)} aria-label={(pins.includes(id)?"Desfijar ":"Fijar ")+label} disabled={!pins.includes(id)&&pins.length>=MAX_PINNED_SECTIONS} onClick={()=>save(togglePinnedSection(pins,id))}>{pins.includes(id)?"Fijado":"Fijar"}</button></div>)}<button type="button" disabled={!pins.length} onClick={()=>save([])}>Quitar todos los accesos</button></div>}{error&&<p role="alert">{error}</p>}</section>
}
