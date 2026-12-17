"use client"
import {useState,useEffect} from "react"
import {supabase} from "../../../../lib/supabase"
import {dayOf,shift,forecast} from "./emailAgenda.mjs"
import s from "./guestEmailSettings.module.css"
const labels={prepared:"Preparado",copied:"Copiado",sent:"Enviado",failed:"Fallido",opened:"Abierto en cliente de correo"}
export default function EmailActivity({propertyId,settings,name,timeZone,onReservation}){
 const [view,change]=useState(""),[day,pick]=useState(()=>dayOf(new Date(),timeZone)),[rows,set]=useState(null),[error,fail]=useState(""),[rev,reload]=useState(0)
 useEffect(()=>{
  if(!view||!day)return
  let live=true
  set(null);fail("")
  async function read(){
    const base=()=>supabase.from("reservas").select("id,numero_reserva,nombre_huesped,email_huesped,fecha_entrada,fecha_salida,estado,checkout_real_at,precio_total,moneda").eq("property_id",propertyId).is("merged_into_id",null).or("no_show.is.null,no_show.eq.false")
    const results=view==="history"?[await supabase.from("hotel_reservation_messages").select("id,reservation_id,status,subject,created_at").eq("property_id",propertyId).eq("channel","email").order("created_at",{ascending:false}).limit(60)]:
    await Promise.all([base().eq("estado","confirmada").eq("fecha_entrada",shift(day,1)).limit(501),base().eq("estado","finalizada").gte("checkout_real_at",shift(day,-2)).lt("checkout_real_at",shift(day,1)).limit(501)])
    if(!live)return
    if(results.some(x=>x.error))throw Error()
    set(results.flatMap(x=>x.data))
  }
  read().catch(()=>{if(live)fail("No se pudo consultar la actividad de correos.")})
  return()=>{live=false}
 },[view,day,propertyId,rev])
 const history=view==="history",items=rows&&day?(history?rows:forecast(rows,day,timeZone,settings,name)):[]
 return <section className={s.card}>
 <h3>Actividad de correos</h3>
 <div className={s.tools}>{[["forecast","Agenda prevista"],["history","Historial"]].map(([id,label])=><button type="button" key={id} aria-pressed={view===id} onClick={()=>change(id)}>{label}</button>)}</div>
 {view&&<>
 {history?<p>Últimos 60 registros del hotel. El envío registrado no confirma la entrega.</p>:<>
 <label>Fecha del hotel<input type="date" value={day} onChange={e=>pick(e.target.value)}/></label>
 <p>Simulación de recordatorios y agradecimientos con las preferencias de pantalla. No programa envíos.</p>
 {rows?.length>=501&&<small>Vista parcial por volumen de reservas.</small>}</>}
 <div className={s.activity}>
 {error?<p role="alert">{error}</p>:!day?<p>Elegí una fecha.</p>:!rows?<p>Cargando…</p>:!items.length?<p>Sin resultados.</p>:items.map(r=><details key={r.id+"-"+r.kind}>
 <summary>{r.subject||"Correo"} · #{r.number||r.reservation_id}</summary>
 {history?<p>{dayOf(r.created_at,timeZone)} · {labels[r.status]||r.status}</p>:<p style={{whiteSpace:"pre-wrap"}}>{r.text}</p>}
 <button type="button" onClick={()=>onReservation(r.reservation_id||r.id)}>Ver reserva</button>
 </details>)}</div>
 <button type="button" onClick={()=>reload(v=>v+1)}>Actualizar</button></>}
 </section>
}
