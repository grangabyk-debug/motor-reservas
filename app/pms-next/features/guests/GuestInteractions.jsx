"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import s from"./guestProfileV2.module.css"
export default function GuestInteractions({propertyId,guestId,aliases=[],fmtDate,onMessages}){
 const ids=[guestId,...aliases.map(a=>a.id)].join(",")
 const[state,setState]=useState({loading:true,rows:[],error:""})
 useEffect(()=>{let live=true;setState({loading:true,rows:[],error:""});supabase.from("inbox_conversations").select("id,channel,status,last_message_at,unread_count").eq("property_id",propertyId).in("guest_profile_id",ids.split(",")).order("last_message_at",{ascending:false}).limit(100).then(r=>{if(live)setState({loading:false,rows:r.error?[]:r.data||[],error:r.error?"No se pudo consultar las conversaciones.":""})});return()=>{live=false}},[propertyId,ids])
 return <section className={s.section}><div className={s.sectionHead}><h3>Interacciones registradas</h3>{onMessages&&<button onClick={onMessages}>Ir a conversaciones</button>}</div><p>Últimas 100 conversaciones vinculadas al perfil. No incluye campañas sin registro ni indica entrega de mensajes.</p>{state.loading?<p role="status">Consultando historial…</p>:state.error?<p role="alert">{state.error}</p>:state.rows.length?state.rows.map(r=><div className={s.match} key={r.id}><span><b>{r.channel||"Canal no identificado"}</b><small>Último mensaje: {fmtDate(r.last_message_at)}</small></span><span>{r.status||"Sin estado"}{r.unread_count>0?" · "+r.unread_count+" sin leer":""}</span></div>):<p>No hay conversaciones vinculadas.</p>}</section>
}
