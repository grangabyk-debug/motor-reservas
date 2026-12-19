"use client"
import {useState,useRef} from "react"
import Link from "next/link"
import {photos,photoUrl,screens,products,lodging,route} from "./tour.mjs"
import s from "./site.module.css"

export function Arrow({back=false}){
 return <svg width="21" height="21" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={back?"M21 12H3m7-7-7 7 7 7":"M3 12h18m-7-7 7 7-7 7"}/></svg>
}
export function Photo({name,priority=false,sizes="(max-width: 760px) 95vw, 42vw"}){
 const [failed,fail]=useState(false)
 return <img src={failed?"/marketing/planning-demo-v3.webp":photoUrl(name)} srcSet={failed?undefined:[560,960,1440,1920].map(w=>photoUrl(name,w)+" "+w+"w").join(", ")}
 sizes={sizes} alt={failed?"Vista de ejemplo del calendario de reservas":photos[name][1]} onError={()=>fail(true)}
 loading={priority?"eager":"lazy"} fetchPriority={priority?"high":"auto"} decoding="async" referrerPolicy="no-referrer"/>
}
const slides=["cabanas","hosterias","hostels"]
export function Hero({price}){
 const [i,set]=useState(0)
 const name=slides[i]
 return <section className={s.hero} id="contenido" tabIndex={-1} aria-label="Software de gestión hotelera">
  <div key={name} className={s.heroPhoto}><Photo name={name} sizes="100vw" priority/></div>
  <div className={s.wrap}><div className={s.lead}>
   <span className={s.eyebrow}>Software de gestión hotelera</span>
   <h1>Gestioná tu hotel <em>de la reserva a la salida.</em></h1>
   <p>Reservas, cobros y limpieza en un mismo sistema. Al empezar el turno sabés quién llega, cuánto falta cobrar y qué habitación está lista.</p>
   <div className={s.actions}><Link href="/registro" className={s.gold}>Solicitar demo <Arrow/></Link><Link href={price} className={s.outline}>Calcular mi plan</Link></div>
  </div></div>
  <div className={s.controls} role="group" aria-label="Fotos de alojamientos">
   <Link href={route(name)} aria-live="polite">{lodging[name][0]}</Link>
   <button type="button" onClick={()=>set((i+2)%3)} aria-label="Foto anterior"><Arrow back/></button>
   <button type="button" onClick={()=>set((i+1)%3)} aria-label="Foto siguiente"><Arrow/></button>
  </div>
 </section>
}
export function Screen({name,priority=false}){
 const [label,title,,file]=screens[name],dialog=useRef(null)
 const src="/marketing/"+file+".webp"
 return <figure className={s.preview}>
  <button aria-label={"Ampliar imagen de "+label} onClick={()=>dialog.current?.showModal()} type="button">
   <img src={src} width="1440" height="900" loading={priority?"eager":"lazy"} alt={label+" en Habitación Llena. "+title}/>
   <span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" width="19" height="19"><path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/></svg></span>
  </button>
  <figcaption>Vista de demostración · {label}</figcaption>
  <dialog aria-label={label+" en detalle"} ref={dialog} onClick={e=>{if(e.target===dialog.current)dialog.current.close()}}>
   <div><b>{label} · Demostración</b><button type="button" onClick={()=>dialog.current.close()} aria-label="Cerrar imagen">Cerrar ×</button></div>
   <section><img src={src} loading="lazy" alt={title}/></section>
  </dialog>
 </figure>
}
export function Explorer(){
 const keys=["planning","turno","reservas","limpieza","caja","tarifas","informes"]
 const [key,set]=useState(keys[0]),[video,play]=useState(false)
 return <section id="funciones" className={s.block}>
 <div className={s.wrap}>
  <div className={s.row}><div><span className={s.eyebrow}>Conocé el PMS</span><h2>Así se trabaja en Habitación Llena</h2></div>
   <Link className={s.more} href="/soluciones">Ver todas las funciones <Arrow/></Link></div>
  <div className={s.tabs} role="group" aria-label="Vistas del sistema">{keys.map(k=><button type="button" key={k} aria-pressed={key===k} onClick={()=>{set(k);play(false)}}>{k==="turno"?"Recepción":screens[k][0]}</button>)}</div>
  <div className={s.explore} id="recorrido-pms">
   <div className={s.copy} aria-live="polite"><h3>{screens[key][1]}</h3><p>{screens[key][2]}</p>
    <Link href={route(key==="turno"?"recepcion":key==="planning"?"reservas":key)} className={s.more}>Ver paso a paso <Arrow/></Link>
    <button type="button" className={s.play} onClick={()=>play(!video)}>{video?"Volver a la captura":"Ver video del calendario"}</button>
   </div>
   {video?<video controls autoPlay muted playsInline preload="metadata" aria-label="Demostración del calendario de reservas" poster="/marketing/planning-demo-v3.webp"><source src="/marketing/planning-tour-v3.mp4" type="video/mp4"/><source src="/marketing/planning-tour-v3.webm" type="video/webm"/></video>:<Screen key={key} name={key}/>}
  </div>
 </div></section>
}
