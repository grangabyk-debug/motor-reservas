"use client"
import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import s from "./rates.module.css"
const labels={price:"Precio neto",min_stay:"Estadía mínima",max_stay:"Estadía máxima",stop_sell:"Venta cerrada",closed_to_arrival:"Cerrado para llegadas",closed_to_departure:"Cerrado para salidas"}
const value=v=>v==null?"—":typeof v==="boolean"?v?"Sí":"No":new Intl.NumberFormat("es-AR",{maximumFractionDigits:6}).format(v)
export default function RateChangeHistory({propertyId,rooms,onClose}){
 const [page,setPage]=useState(0),[rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState("")
 const [filters,set]=useState({room:"",from:"",to:"",operation:""})
 const field=k=>({value:filters[k],onChange:e=>{setPage(0);set(v=>({...v,[k]:e.target.value}))}})
 useEffect(()=>{
  let active=true
  setRows([]);setError("")
  const {room,operation,from,to}=filters
  if(from&&to&&to<from){setLoading(false);setError("Revisá el rango de fechas.");return}
  setLoading(true)
  let query=supabase.from("hotel_rate_calendar_history").select("id,habitacion_id,stay_date,changed_at,actor_id,operation,before_values,after_values").eq("property_id",propertyId)
  if(room)query=query.eq("habitacion_id",room)
  if(operation)query=query.eq("operation",operation)
  if(from)query=query.gte("stay_date",from)
  if(to)query=query.lte("stay_date",to)
  query.order("id",{ascending:false}).range(page*25,page*25+25).then(r=>{
   if(!active)return
   if(r.error)throw r.error
   setRows(r.data||[])
  }).catch(e=>{if(active)setError(e.message||"No se pudo consultar el historial.")}).finally(()=>{if(active)setLoading(false)})
  return()=>{active=false}
 },[propertyId,page,filters])
 return <aside className={s.editor+" "+s.history} role="dialog" aria-label="Historial de tarifas" onKeyDown={e=>{if(e.key==="Escape")onClose()}}>
 <div className={s.editorHead}><h3>Registros de cambios</h3><button autoFocus onClick={onClose}>Cerrar ×</button></div>
 <div className={s.editorBody}>
 <div className={s.formGrid}>
  <label className={s.field}>Habitación<select {...field("room")}><option value="">Todas</option>{rooms.map(r=><option key={r.id} value={r.id}>{r.nombre} · {r.tipo}</option>)}</select></label>
  <label className={s.field}>Operación<select {...field("operation")}><option value="">Todas</option><option value="UPDATE">Cambio</option><option value="INSERT">Alta</option><option value="DELETE">Retiro</option></select></label>
  <label className={s.field}>Noche desde<input type="date" {...field("from")}/></label>
  <label className={s.field}>Noche hasta<input type="date" min={filters.from} {...field("to")}/></label>
 </div>
 <small>Calendario de tarifa base. Importes netos en la moneda vigente al editar.</small>
 {error&&<p role="alert">{error}</p>}{loading?<p>Cargando…</p>:rows.length?rows.slice(0,25).map(r=><article className={s.historyItem} key={r.id}>
 <b>{rooms.find(x=>String(x.id)===String(r.habitacion_id))?.nombre||"Habitación "+r.habitacion_id} · {r.stay_date}</b>
 <small>{new Date(r.changed_at).toLocaleString("es-AR")} · {({INSERT:"Alta",UPDATE:"Cambio",DELETE:"Retiro"})[r.operation]} · <span title={r.actor_id||"Sistema"}>{r.actor_id?"Usuario "+r.actor_id.slice(0,8):"Sistema"}</span></small>
 {Object.entries(labels).filter(([k])=>r.before_values?.[k]!==r.after_values?.[k]).map(([k,label])=><p key={k}>{label} · {value(r.before_values?.[k])} → {value(r.after_values?.[k])}</p>)}</article>):!error&&<p>No hay cambios para estos filtros.</p>}</div>
 <footer className={s.historyPager}><button disabled={!page||loading} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>Página {page+1}</span><button disabled={rows.length<=25||loading} onClick={()=>setPage(p=>p+1)}>Siguiente</button></footer></aside>
}
