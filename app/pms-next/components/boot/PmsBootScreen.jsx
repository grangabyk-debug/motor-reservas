"use client"

import {useEffect,useState} from "react"
import s from "./PmsBootScreen.module.css"

export default function PmsBootScreen({ready=false,property,onComplete}){
 const[leaving,setLeaving]=useState(false)
 const propertyName=property?.name||"Habitación Llena"
 useEffect(()=>{
  if(!ready||!onComplete)return
  if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){onComplete();return}
  setLeaving(true)
  const timer=window.setTimeout(onComplete,240)
  return()=>window.clearTimeout(timer)
 },[ready,onComplete])
 return <div className={s.screen+" "+(leaving?s.leaving:"")} role="status" aria-live="polite" aria-label={ready?"Panel listo":"Preparando tu hotel"}>
  <div className={s.image} aria-hidden="true"/>
  <div className={s.content}>
   <div className={s.brand}><svg width="46" height="46" viewBox="0 0 42 42" aria-hidden="true"><rect width="42" height="42" rx="7" fill="#183647"/><path d="M11 31V12h6v8h8v-8h6v19h-6v-6h-8v6z" fill="#F7F2E8"/><path d="M32 9h5v5h-5z" fill="#B9915C"/></svg><span>Habitación Llena<small>Gestión hotelera</small></span></div>
   <div className={s.hero}><p>{ready?"Bienvenido a":"Preparando tu hotel"}</p><h1>{propertyName}</h1><div className={s.progress} aria-hidden="true"><i className={ready?s.ready:""}/></div><p className={s.detail}>{ready?"Abriendo el panel":"Cargando el acceso y la información del alojamiento…"}</p></div>
   <small className={s.credit}>Fotografía ilustrativa · Pexels</small>
  </div>
 </div>
}
