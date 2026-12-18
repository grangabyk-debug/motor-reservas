"use client"
import{useState}from"react"
import s from"./bookingEngine.module.css"
const safeColor=(value,fallback)=>typeof value==="string"&&/^#[0-9a-f]{6}$/i.test(value)?value:fallback
export function bookingColors(engine){return {"--engine-primary":safeColor(engine?.primary_color,"#5B5CEB"),"--engine-accent":safeColor(engine?.accent_color,safeColor(engine?.primary_color,"#7C5CFC"))}}
export default function BookingBrandHeader({compact=false,name,logo,label="RESERVA DIRECTA",children}){const[failed,setFailed]=useState(null);const hotel=name||"Habitación Llena";return <header className={s.header}>{!compact&&<div className={s.brand}>{logo&&failed!==logo?<img className={s.brandLogo} src={logo} alt="" onError={()=>setFailed(logo)}/>:<span>{hotel[0]}</span>}<div><h1>{hotel}</h1>{label&&<span>{label}</span>}</div></div>}<div className={s.headerActions}>{children}</div></header>}
