"use client"
import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import s from "./messages.module.css"

export async function desk(propertyId,action,params={}){
  const {data,error}=await supabase.rpc("hl_inbox_desk",{p_property_id:propertyId,p_action:action,...params})
  if(error||!data)throw Error(error?.code==="P0001"?error.message:"No se pudo completar la operación. Revisá tus permisos y volvé a intentar.")
  return data
}
const stamp=value=>new Date(value).toLocaleString("es-AR",{dateStyle:"short",timeStyle:"short"})
function useRows(propertyId,action,thread){
  const [rows,setRows]=useState(null),[error,setError]=useState(""),[version,refresh]=useState(0)
  useEffect(()=>{
    if(!action)return
    let current=true
    setRows(null);setError("")
    desk(propertyId,action,{p_thread:thread??null}).then(data=>{if(current)setRows(data)}).catch(e=>{if(current)setError(e.message)})
    return()=>{current=false}
  },[propertyId,action,thread,version])
  return {rows,error,refresh:()=>refresh(v=>v+1)}
}

export function StartDesk({propertyId,onOpen,onClose,canStart}){
  const [tab,setTab]=useState(canStart?"stays":"agenda"),[query,setQuery]=useState(""),[stay,setStay]=useState(null)
  const [body,setBody]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("")
  const list=useRows(propertyId,tab)
  async function run(fn){
    if(busy)return
    setBusy(true);setError("")
    try{await fn()}catch(e){setError(e.message)}finally{setBusy(false)}
  }
  function send(){
    if(!stay||!body.trim())return
    run(async()=>{
      const result=await desk(propertyId,"start",{p_stay:stay.id,p_body:body.trim()})
      setBody("")
      await onOpen(result.conversation_id)
    })
  }
  return <div className={s.desk}>
    <div className={s.tabs}>
      {canStart&&<button disabled={busy} aria-pressed={tab==="stays"} onClick={()=>setTab("stays")}>Iniciar conversación</button>}
      <button disabled={busy} aria-pressed={tab==="agenda"} onClick={()=>setTab("agenda")}>Próximos mensajes</button>
      <button disabled={busy} aria-label="Cerrar" onClick={onClose}>×</button>
    </div>
    {(list.error||error)&&<p role="alert">{list.error||error}</p>}
    {!list.rows&&!list.error&&<p>Cargando…</p>}
    {tab==="stays"?<>
      <h3>Portal del huésped</h3>
      <p>Solo se muestran reservas con check-in realizado y portal vigente.</p>
      {!stay?<><input aria-label="Buscar reserva" placeholder="Nombre o número de reserva" value={query} onChange={e=>setQuery(e.target.value)}/>
      {list.rows?.filter(r=>(r.name+" "+r.id).toLowerCase().includes(query.trim().toLowerCase())).map(r=>
        <button key={r.id} className={s.row} onClick={()=>setStay(r)}><b>{r.name} · #{r.id}</b><span>{r.arrival} → {r.departure}</span></button>)}
      {list.rows?.length===0&&<p>No hay estadías con portal disponible.</p>}</>:<>
      <article className={s.row}><b>{stay.name} · Reserva #{stay.id}</b><span>{stay.arrival} → {stay.departure}</span>
      <button className={s.action} disabled={busy} onClick={()=>{setStay(null);setBody("")}}>Cambiar huésped</button></article>
      <textarea aria-label="Primer mensaje" disabled={busy} rows={5} placeholder="Escribí el mensaje para el huésped…" maxLength={2000} value={body} onChange={e=>setBody(e.target.value)}/>
      <button className={s.primary} disabled={busy||!body.trim()} onClick={send}>{busy?"Enviando…":"Enviar al portal"}</button></>}
    </>:<>
      <h3>Agenda de revisión</h3><p>Hora local del dispositivo. Cada borrador requiere envío manual. Marcá la revisión como hecha para retirarlo de la lista.</p>
      {list.rows?.length===0&&<p>No hay borradores pendientes.</p>}
      {list.rows?.map(r=><article className={s.row} key={r.id}>
        <b>{stamp(r.review_at)} · {r.contact_name} · #{r.reservation_id}</b><span>{r.body}</span>
        <div className={s.tools}><button className={s.action} disabled={busy} onClick={()=>run(()=>onOpen(r.conversation_id,r))}>Revisar en el chat</button>
        <button className={s.action} disabled={busy} onClick={()=>run(async()=>{await desk(propertyId,"close",{p_thread:r.conversation_id,p_entry:r.id});list.refresh()})}>Revisión hecha</button></div>
      </article>)}
    </>}
  </div>
}

export function GuestPanel({propertyId,thread,children,context,canMaintain,onNavigate}){
  const [tab,setTab]=useState("Reserva"),[body,setBody]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("")
  const list=useRows(propertyId,tab==="Notas"?"notes":null,thread.id)
  async function save(){
    if(!body.trim()||busy)return
    setBusy(true);setError("")
    try{await desk(propertyId,"note",{p_thread:thread.id,p_body:body.trim()});setBody("");list.refresh()}
    catch(e){setError(e.message)}finally{setBusy(false)}
  }
  const items=context?.maintenance||[]
  return <>
    <div className={s.profile}><b>{thread.contact_name||"Huésped"}</b><small>{thread.channel==="guest_portal"?"Portal del huésped":thread.channel}</small></div>
    <div className={s.tabs}>{["Canales","Reserva","Notas",...(canMaintain?["Tickets"]:[])].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
    {tab==="Reserva"?children:<div className={s.desk}>
      {tab==="Canales"?<><b>{thread.channel==="guest_portal"?"Portal del huésped · Envío manual":thread.channel+" · Solo lectura"}</b><p>{thread.contact_email}</p><p>{thread.contact_phone}</p></>:tab==="Notas"?<>
        <b>Nota interna</b><p>Solo para el equipo. El huésped no la recibe.</p>
        <textarea aria-label="Nota interna" rows={4} maxLength={2000} disabled={busy} value={body} onChange={e=>setBody(e.target.value)}/>
        <button className={s.action} disabled={busy||!body.trim()} onClick={save}>Guardar nota interna</button>
        {(error||list.error)&&<p role="alert">{error||list.error}</p>}
        {list.rows?.length===0&&<p>Sin notas internas.</p>}
        {list.rows?.map(n=><article className={s.row} key={n.id}><small>{n.mine?"Vos":"Equipo"} · {stamp(n.created_at)}</small><span>{n.body}</span></article>)}
      </>:<>
        <b>Mantenimiento</b>
        {items.map((m,i)=><article className={s.row} key={m.id||i}>{m.title} · {m.status}</article>)}
        {!items.length&&<p>Sin incidencias vinculadas.</p>}
        <button className={s.action} onClick={()=>onNavigate?.("maintenance")}>Ir a mantenimiento</button>
      </>}
    </div>}
  </>
}
