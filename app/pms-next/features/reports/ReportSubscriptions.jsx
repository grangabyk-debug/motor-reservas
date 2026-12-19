"use client"
import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {usePendingChanges} from "../../core/SaveChanges"
import {editDefinition,prettyDay,readAll} from "../reception/deskModel.mjs"
import {reportLabels,audiences,frequencies,weekdays,scheduleText,localTime,ruleValues,deliveryLabel} from "./subscriptions.mjs"
import s from "../reception/deskTools.module.css"

const table="hl_report_schedules"
const columns="id,report,cadence,weekday,hour_local,zone,audience,destination,address,active,revision"
export default function ReportSubscriptions({pid,role,timeZone}){
 const manage=["owner","manager","admin"].includes(role)
 const zone=timeZone||"America/Argentina/Buenos_Aires"
 const [model,set]=useState(null),[version,reload]=useState(0),[draft,edit]=useState(null)
 const [error,fail]=useState(""),[note,status]=useState(""),[busy,lock]=useState(false),[view,choose]=useState(manage?"rules":"history")
 usePendingChanges("reports",!!draft,()=>edit(null))
 useEffect(()=>{
  let live=true
  set(null);fail("")
  async function read(){
   const [rules,inbox]=await Promise.all([
    manage?readAll(()=>supabase.from(table).select(columns).eq("property_id",pid).order("configured_at",{ascending:false})):[],
    supabase.rpc("hl_report_inbox",{pid})
   ])
   if(inbox.error||!Array.isArray(inbox.data?.plans)||!Array.isArray(inbox.data?.runs))throw Error()
   if(live)set({...inbox.data,rules})
  }
  read().catch(()=>{if(live)fail("No pudimos leer la programación. Revisá tus permisos o volvé a intentar.")})
  return()=>{live=false}
 },[pid,version,manage])
 function open(item){
  status("");fail("")
  edit(item?{...item,hour_local:item.hour_local.slice(0,5)}:{report:"arrivals",cadence:"daily",weekday:1,hour_local:"08:00",zone,audience:"manager",destination:"inbox",address:""})
 }
 function patch(k,v){edit(d=>({...d,[k]:v}))}
 async function save(e,item=draft,toggle=false){
  e.preventDefault()
  if(!manage||busy||!item)return
  lock(true);fail("");status("")
  try{
   await editDefinition(supabase,table,pid,item,toggle?{active:!item.active}:ruleValues(item))
   status(toggle?(item.active?"Programación pausada.":"Programación reanudada."):"Programación guardada. No se enviaron correos.")
   edit(null);reload(v=>v+1)
  }catch(e){fail(e?.message||"No se pudo guardar.")}
  finally{lock(false)}
 }
 return <section className={s.root}>
  <div className={s.hero}><span>Centro de informes</span><h2>Informes programados</h2>
   <p>Al abrir o actualizar esta bandeja se prepara el último resumen pendiente de cada programación. No hay envíos externos ni tareas en segundo plano.</p>
  </div>
  {!draft&&<div className={s.row}>
   <div className={s.tabs}>{manage&&<button type="button" aria-pressed={view==="rules"} onClick={()=>choose("rules")}>Programación</button>}
    <button type="button" aria-pressed={view==="history"} onClick={()=>choose("history")}>Bandeja e historial</button></div>
   <div className={s.actions}><button type="button" disabled={busy} onClick={()=>reload(v=>v+1)}>Actualizar</button>
    {manage&&view==="rules"&&<button type="button" className={s.gold} disabled={busy||!model} onClick={()=>open(null)}>+ Programar informe</button>}</div>
  </div>}
  {note&&<p role="status">{note}</p>}
  {!model&&!error&&<p>Cargando informes…</p>}
  {draft&&manage?<form className={s.card} onSubmit={e=>save(e)}>
   <h3>{draft.id?"Editar programación":"Programar informe"}</h3>
   <div className={s.grid}>
    {[["report","Informe",reportLabels],["cadence","Frecuencia",frequencies]].map(([key,title,items])=><label key={key}>{title}<select value={draft[key]} onChange={e=>patch(key,e.target.value)}>{Object.entries(items).map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>)}
    {draft.cadence==="weekly"&&<label>Día<select value={draft.weekday} onChange={e=>patch("weekday",e.target.value)}>{weekdays.map((day,i)=><option key={day} value={i+1}>{day}</option>)}</select></label>}
    <label>Hora local<input required type="time" value={draft.hour_local} onChange={e=>patch("hour_local",e.target.value)}/></label>
    <label>Rol destinatario<select value={draft.audience} onChange={e=>patch("audience",e.target.value)}>{Object.entries(audiences).map(([key,text])=><option key={key} value={key}>{text}</option>)}</select></label>
    <label>Destino<select value={draft.destination} onChange={e=>patch("destination",e.target.value)}><option value="inbox">Bandeja del PMS</option><option value="email">Correo · solo preparar</option></select></label>
    {draft.destination==="email"&&<label>Correo del destinatario<input type="email" required maxLength={254} value={draft.address} onChange={e=>patch("address",e.target.value)}/></label>}
   </div>
   <div className={s.note}><b>{reportLabels[draft.report]} · {scheduleText(draft)}</b>
    <p>{draft.zone} · {audiences[draft.audience]}</p>
    <p>{draft.destination==="email"?"Se guardará el destino para una futura entrega. Solo los administradores de informes verán el resumen preparado.":"El equipo del rol elegido con acceso a Informes podrá ver el resumen en esta bandeja. La administración también puede consultarlo."}</p></div>
   <div className={s.end}><button type="button" disabled={busy} onClick={()=>{edit(null);fail("")}}>Cancelar</button><button type="submit" className={s.gold} disabled={busy}>{busy?"Guardando…":"Guardar programación"}</button></div>
  </form>:view==="rules"&&model?<div className={s.card}>
   <h3>Programación del hotel</h3>
   {!model.rules.length&&<p>Programá llegadas, salidas, estadías previstas o reservas nuevas para tu equipo.</p>}
   {model.rules.map(rule=>{
    const next=model.plans.find(p=>p.id===rule.id)
    return <div key={rule.id} className={s.line}>
     <div><b>{reportLabels[rule.report]}</b><small>{scheduleText(rule)} · {audiences[rule.audience]}</small><small>{rule.destination==="inbox"?"Bandeja del PMS":rule.address+" · sin envío"}</small></div>
     <div><b>{rule.active?"Próximo horario · "+localTime(next?.next,rule.zone):"En pausa"}</b><small>{next?.last?"Último · "+deliveryLabel(rule)+" · "+localTime(next.last,rule.zone):"Sin preparaciones"}</small><small>{rule.zone}</small></div>
     <div className={s.actions}><button type="button" disabled={busy} onClick={()=>open(rule)}>Editar</button><button type="button" disabled={busy} onClick={e=>save(e,rule,true)}>{rule.active?"Pausar":"Reanudar"}</button></div>
    </div>
   })}
  </div>:model?<div className={s.card}>
   <h3>Últimos resúmenes</h3>
   <p>Hasta 100 registros. Las cifras corresponden al momento de preparación.</p>
   {!model.runs.length&&<p className={s.note}>Todavía no hay informes disponibles para tu rol.</p>}
   {model.runs.map(r=><article key={r.schedule_id+r.scheduled_at} className={s.details}>
    <b>{reportLabels[r.report]} · {prettyDay(r.business_day)}</b>
    <small>{deliveryLabel(r)} · {localTime(r.prepared_at,zone)} · {audiences[r.audience]}</small>
    <div className={s.line}><span>Reservas <b>{r.summary.reservations}</b></span><span>Pasajeros <b>{r.summary.guests}</b></span><span>Reservas por asignar <b>{r.summary.pending}</b></span></div>
   </article>)}
  </div>:null}
  {error&&<p role="alert">{error}</p>}
 </section>
}
