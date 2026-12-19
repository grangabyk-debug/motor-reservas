"use client"
import {useState,useEffect} from "react"
import {supabase} from "../../../../lib/supabase"
import {dayOf,shift,forecast} from "./emailAgenda.mjs"
import {GUEST_EMAIL_TYPES} from "../../core/guestEmails.mjs"
import s from "./guestEmailSettings.module.css"

const labels={prepared:"Preparado",copied:"Copiado",sent:"Enviado",failed:"Fallido",opened:"Abierto en cliente de correo"}
const titles=Object.fromEntries(GUEST_EMAIL_TYPES.map(t=>[t.id,t.title]))
export default function EmailActivity({propertyId,settings,name,timeZone,onReservation,history=false}){
 const [day,pick]=useState(()=>dayOf(new Date(),timeZone)),[result,set]=useState(null),[error,fail]=useState(""),[rev,reload]=useState(0)
 const {enabled,arrivalDays,thanksDays}=settings.schedule
 useEffect(()=>{
  let live=true
  set(null);fail("")
  if(!history&&!day)return
  async function read(){
   if(history){
    const {data,error}=await supabase.from("hotel_reservation_messages").select("id,reservation_id,status,subject,created_at").eq("property_id",propertyId).eq("channel","email").order("created_at",{ascending:false}).limit(60)
    if(error)throw error
    if(live)set({rows:data})
    return
   }
   const base=()=>supabase.from("reservas").select("id,numero_reserva,nombre_huesped,email_huesped,fecha_entrada,fecha_salida,estado,checkout_real_at,precio_total,moneda").eq("property_id",propertyId).is("merged_into_id",null).or("no_show.is.null,no_show.eq.false")
   const [arrivals,departures,log]=await Promise.all([
    settings.templates.arrival.enabled?base().eq("estado","confirmada").eq("fecha_entrada",shift(day,arrivalDays)).limit(501):{data:[]},
    settings.templates.thanks.enabled?base().eq("estado","finalizada").gte("checkout_real_at",shift(day,-thanksDays-1)).lt("checkout_real_at",shift(day,2-thanksDays)).limit(501):{data:[]},
    enabled?supabase.rpc("hl_starter_mail_day",{pid:propertyId,day_key:day}):{data:[]}
   ])
   if(!live)return
   if(arrivals.error||departures.error||log.error)throw Error()
   const ids=[...new Set(log.data.map(e=>e.id))]
   const rows=[...arrivals.data,...departures.data]
   for(let start=0;start<ids.length;start+=75){
    const {data,error}=await base().in("id",ids.slice(start,start+75))
    if(!live)return
    if(error)throw error
    rows.push(...data)
   }
   set({rows:forecast(rows,day,timeZone,settings,name,log.data),partial:[arrivals,departures,log].some(r=>r.data.length>=501)})
  }
  read().catch(()=>{if(live)fail("No se pudo consultar la actividad de correos. Volvé a intentar.")})
  return()=>{live=false}
 },[history,day,propertyId,rev,arrivalDays,thanksDays,enabled,settings,name,timeZone])
 return <section className={s.card}>
  <div className={s.tools}>
   <h3>{history?"Historial de correos":enabled?"Agenda interna":"Simulación de fechas"}</h3>
   {!history&&<label>Fecha del hotel<input type="date" value={day} onChange={e=>pick(e.target.value)}/></label>}
   <button type="button" onClick={()=>reload(v=>v+1)}>Actualizar</button>
  </div>
  <p>{history?"Últimos 60 registros. El envío registrado no confirma la entrega.":enabled?"Se muestran los eventos registrados desde la activación y los avisos por fecha. No se envían correos.":"Vista previa de llegadas y agradecimientos con las reglas de pantalla. No se guarda ni se envía nada."}</p>
  {result?.partial&&<small>Vista parcial por volumen de reservas.</small>}
  <div className={s.activity}>
   {error?<p role="alert">{error}</p>:!history&&!day?<p>Elegí una fecha.</p>:!result?<p>Cargando…</p>:!result.rows.length?<p>{history?"Todavía no hay registros.":"No hay mensajes previstos para esta fecha. Revisá las plantillas activas y el correo del huésped."}</p>:result.rows.map(r=><details key={r.uid||r.id}>
    <summary><b>{history?dayOf(r.created_at,timeZone):r.time}</b> · {history?labels[r.status]||r.status:titles[r.kind]} · #{r.number||r.reservation_id} <span>{r.subject||"Correo"}</span></summary>
    {!history&&<p style={{whiteSpace:"pre-wrap"}}>{r.text}</p>}
    {onReservation&&<button type="button" onClick={()=>onReservation(r.reservation_id||r.id)}>Ver reserva</button>}
   </details>)}
  </div>
 </section>
}
