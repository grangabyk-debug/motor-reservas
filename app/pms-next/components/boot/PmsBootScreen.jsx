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
   <div className={s.brand}><img src="/logo-habitacion-llena.png" width="46" height="46" alt="" style={{borderRadius:10}}/><span>Habitación Llena<small>Gestión hotelera</small></span></div>
   <div className={s.hero}><p>{ready?"Bienvenido a":"Preparando tu hotel"}</p><h1>{propertyName}</h1><div className={s.progress} aria-hidden="true"><i className={ready?s.ready:""}/></div><p className={s.detail}>{ready?"Abriendo el panel":"Cargando el acceso y la información del alojamiento…"}</p></div>
   <small className={s.credit}>Fotografía ilustrativa · Pexels</small>
  </div>
 </div>
}
