"use client"

import{useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import {NAV_LABELS} from "../../core/navigation"
import s from"./pms-global-search.module.css"

export default function PmsGlobalSearch({open,onClose,propertyId,onNavigate,allowedViews=[]}){
  const[q,setQ]=useState(""),[results,setResults]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState("")
  const inputRef=useRef(null),allowed=useMemo(()=>new Set(allowedViews),[allowedViews])
  const maySearchReservations=allowed.has("reservations"),maySearchGuests=allowed.has("guests"),maySearchRooms=allowed.has("planning")
  const dialog=useRef(null),previous=useRef(null)
  const fold=value=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()
  const sections=allowedViews.filter(id=>NAV_LABELS[id]&&fold(NAV_LABELS[id]).includes(fold(q))).slice(0,q.trim()?8:5)
  useEffect(()=>{
    if(!open){setQ("");setResults([]);setError("");return}
    const el=dialog.current
    previous.current=document.activeElement
    el.showModal()
    inputRef.current?.focus()
    return()=>{el.close();previous.current?.focus?.({preventScroll:true})}
  },[open])
  useEffect(()=>{
    setResults([]);setError("");setLoading(false)
    const term=q.replace(/[^\p{L}\p{N}@.+ '\-]/gu," ").trim().slice(0,80)
    if(!open||!propertyId||term.length<2||!(maySearchReservations||maySearchGuests||maySearchRooms))return
    const controller=new AbortController()
    let live=true;setLoading(true)
    const timer=setTimeout(async()=>{
      try{
        const queries=[]
        if(maySearchReservations)queries.push(supabase.from("reservas").select("id,numero_reserva,nombre_huesped,fecha_entrada,fecha_salida,estado").eq("property_id",propertyId).or(`nombre_huesped.ilike.%${term}%,numero_reserva.ilike.%${term}%`).order("fecha_entrada",{ascending:false}).limit(8).abortSignal(controller.signal).then(result=>({kind:"reservation",result})))
        if(maySearchGuests)queries.push(supabase.from("hotel_guest_profiles").select("id,full_name,email,phone,country").eq("property_id",propertyId).is("merged_into_id",null).or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`).limit(8).abortSignal(controller.signal).then(result=>({kind:"guest",result})))
        if(maySearchRooms)queries.push(supabase.from("habitaciones").select("id,nombre,tipo,estado").eq("property_id",propertyId).eq("activa",true).or(`nombre.ilike.%${term}%,tipo.ilike.%${term}%`).limit(8).abortSignal(controller.signal).then(result=>({kind:"room",result})))
        const bundles=await Promise.all(queries),next=[]
        for(const bundle of bundles){if(bundle.result.error)throw bundle.result.error;for(const item of bundle.result.data||[]){if(bundle.kind==="reservation")next.push({kind:"reservation",id:item.id,title:item.nombre_huesped||`Reserva #${item.numero_reserva||item.id}`,meta:`Reserva ${item.numero_reserva||item.id} · ${item.fecha_entrada} → ${item.fecha_salida} · ${item.estado||""}`});else if(bundle.kind==="guest")next.push({kind:"guest",id:item.id,title:item.full_name||item.email||"Huésped",meta:[item.email,item.phone,item.country].filter(Boolean).join(" · ")});else next.push({kind:"room",id:item.id,title:`Habitación ${item.nombre}`,meta:[item.tipo,item.estado].filter(Boolean).join(" · ")})}}
        if(live)setResults(next)
      }catch{if(live)setError("No pudimos consultar los datos. Volvé a intentarlo.")}
      finally{if(live)setLoading(false)}
    },220)
    return()=>{live=false;controller.abort();clearTimeout(timer)}
  },[q,open,propertyId,maySearchReservations,maySearchGuests,maySearchRooms])

  function choose(result){
    onClose()
    if(result.kind==="reservation"&&maySearchReservations)onNavigate("reservations",{reservationId:result.id})
    else if(result.kind==="guest"&&maySearchGuests)onNavigate("guests",{guestProfileId:result.id})
    else if(result.kind==="room"&&maySearchRooms)onNavigate("planning")
  }
  function keys(e){
    if(e.isComposing)return
    const options=Array.from(dialog.current.querySelectorAll("[data-choice]"))
    const i=options.indexOf(e.target)
    if(e.key==="Enter"&&e.target===inputRef.current){e.preventDefault();options[0]?.click()}
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault()
      const next=e.key==="ArrowDown"?i+1:i<0?options.length-1:i-1
      ;(options[next]||inputRef.current)?.focus()
    }
  }
  if(!open)return null
  const kinds=["secciones",maySearchReservations&&"reservas",maySearchGuests&&"huéspedes",maySearchRooms&&"habitaciones"].filter(Boolean).join(", ")
  return <dialog ref={dialog} className={s.panel} aria-label="Búsqueda global" onKeyDown={keys} onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
    <header><span aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg></span>
    <input ref={inputRef} aria-label={"Buscar "+kinds} value={q} maxLength={80} autoComplete="off" onChange={e=>{setQ(e.target.value);setResults([])}} placeholder={"Buscar "+kinds+"…"}/>
    <button className={s.close} type="button" onClick={onClose}>Cerrar</button></header>
    <div className={s.body}>
     <div role="status" className={error?s.error:s.hint}>{error||(loading?"Buscando…":q.trim().length<2?"Escribí para buscar o elegí una sección.":!results.length&&!sections.length?"No encontramos coincidencias.":(results.length+sections.length)+" resultados")}</div>
     <div className={s.results}>
     {results.map(item=><button type="button" data-choice key={item.kind+item.id} onClick={()=>choose(item)}><span className={s.kind}>{item.kind==="reservation"?"Reserva":item.kind==="guest"?"Huésped":"Habitación"}</span><b>{item.title}</b><small>{item.meta}</small></button>)}
     {sections.map(id=><button type="button" data-choice key={id} onClick={()=>{onClose();onNavigate(id)}}><span className={s.kind}>Sección</span><b>{NAV_LABELS[id]}</b></button>)}
     </div>
    </div>
  </dialog>
}
