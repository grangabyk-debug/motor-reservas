"use client"
import {useCallback,useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import s from "./growth.module.css"
import {reviewStats,filterReviews} from "./reviews.mjs"

const labels={new:"Pendiente",contacted:"Contactado",resolved:"Resuelto",archived:"Archivado"}
export default function ReputationPanel({propertyId}){
 const [rows,setRows]=useState([]),[filter,setFilter]=useState(""),[busy,setBusy]=useState(true),[error,setError]=useState("")
 const refresh=useCallback(async(item,status)=>{
  setBusy(true);setError("")
  try{
   const {data,error}=await supabase.rpc("hl_crm_reviews",{pid:propertyId,origin:item?.origin??null,rid:item?.id??null,next_status:status??null})
   if(error||!Array.isArray(data))throw Error()
   setRows(data)
  }catch{setRows([]);setError("No se pudo actualizar la reputación. Revisá el acceso a CRM Marketing y volvé a intentar.")}
  finally{setBusy(false)}
 },[propertyId])
 useEffect(()=>{refresh()},[refresh])
 const {score,pending}=reviewStats(rows),visible=filterReviews(rows,filter)
 return <section className={s.reputation}>
  <div className={s.toolbar}><div><h2>Reputación</h2><p>Últimas 200 opiniones del portal durante y después de la estadía. El seguimiento es interno.</p></div>
   <button disabled={busy} onClick={()=>refresh()}>Actualizar</button></div>
  {error?<p role="alert" className={s.error}>{error}</p>:<>
   <div className={s.stats}><article><span>Opiniones</span><b>{rows.length}</b></article><article><span>Promedio sobre 5</span><b>{score}</b></article><article><span>Pendientes</span><b>{pending}</b></article></div>
   <label>Filtrar opiniones <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Todas</option><option value="low">Hasta 3 puntos</option>{Object.entries(labels).map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>
   {busy?<p role="status">Actualizando opiniones…</p>:visible.length===0?<p>{rows.length?"No hay opiniones con este filtro.":"Todavía no recibiste opiniones del portal."}</p>:visible.map(item=><article key={item.origin+item.id}>
    <strong>{item.score} / 5 · {item.phase==="during_stay"?"Durante la estadía":"Después del egreso"}</strong>
    <small>{new Date(item.created_at).toLocaleDateString("es-AR")} · Reserva #{item.reservation_id}</small>
    <p>{item.comment||"Sin comentario"}</p>
    <label>Seguimiento <select value={item.status} onChange={e=>refresh(item,e.target.value)}>{Object.entries(labels).map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>
   </article>)}
  </>}
 </section>
}
