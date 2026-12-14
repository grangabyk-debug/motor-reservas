"use client"

import {useEffect,useRef,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import s from "./nightAudit.module.css"
import DailyFinanceClosePanel from "./DailyFinanceClosePanel"
import switchUi from "../settings/cancellation-policies.module.css"
import controls from "../../components/system/pmsAction.module.css"

const PHASES=[["preventive","Revisión preventiva"],["review","Revisión del cierre"],["summary","Resumen gerencial"]]
const STATUS={recorded:"Registrado",pending:"Con pendientes",failed:"Error",not_recorded:"Sin registro"}
const LABELS={
 no_confirmed_net_payment:"Reservas sin pago confirmado ni depósito retenido",
 checkout_room_folio_balance:"Habitaciones con saldo al vencimiento de salida",
 no_linked_issued_internal_receipt:"Pagos sin recibo interno emitido vinculado",
 payment_status_needs_review:"Reservas con estado de pago no reconocido",
 payment_status_checkout_discrepancy:"Pagos con criterio de validación diferente al check-out",
 checkout_folio_currency_review:"Habitaciones con moneda de folio por revisar",
 arrival_pending:"Llegadas pendientes",departure_pending:"Salidas pendientes"
}
function label(kind){return LABELS[kind]||"Incidencia: "+kind}
function previousDay(day){const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10)}
function displayDate(value){return value?new Intl.DateTimeFormat("es-AR",{dateStyle:"short",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z")):"—"}
function displayTime(value){return value?new Intl.DateTimeFormat("es-AR",{dateStyle:"short",timeStyle:"short",timeZone:"UTC"}).format(new Date(value))+" UTC":"—"}
function money(value,currency){if(value==null||!currency)return "Importe no disponible";try{return new Intl.NumberFormat("es-AR",{style:"currency",currency}).format(Number(value))}catch{return "Importe no disponible"}}
function Counts({counts}){
 if(counts==null)return <p className={s.muted}>Sin datos registrados para esta revisión.</p>
 const rows=Object.entries(counts)
 return rows.length?<dl className={s.counts}>{rows.map(([kind,count])=><div key={kind}><dt>{label(kind)}</dt><dd>{count}</dd></div>)}</dl>:<p className={s.muted}>Sin incidencias en los controles ejecutados.</p>
}
function FinancialReview({source}){
 const charges=source?.dated_charges, ledger=source?.ledger, cash=source?.cash_sessions
 return <details><summary>Detalle de Caja y Finanzas</summary>
 <h4>Cargos registrados por fecha de servicio</h4>{Array.isArray(charges)?charges.length?<dl className={s.counts}>{charges.map((r,i)=><div key={i}><dt>{r.currency||"Moneda no indicada"} · {r.items} cargos · Impuestos: {money(r.tax,r.currency)}</dt><dd>{money(r.gross,r.currency)}</dd></div>)}</dl>:<p className={s.muted}>No hay cargos fechados registrados.</p>:<p className={s.muted}>Datos no disponibles.</p>}
 <h4>Diario contable vigente (fecha UTC, sin congelar)</h4>{Array.isArray(ledger)?ledger.length?<dl className={s.counts}>{ledger.map((r,i)=><div key={i}><dt>{r.currency||"Moneda no indicada"} · Debe: {money(r.debit,r.currency)}</dt><dd>Haber: {money(r.credit,r.currency)}</dd></div>)}</dl>:<p className={s.muted}>No hay movimientos registrados en el diario para esta fecha.</p>:<p className={s.muted}>Datos no disponibles.</p>}
 <h4>Turnos de caja consultados</h4>{Array.isArray(cash)?cash.length?<div className={s.issueList}>{cash.map((r,i)=><div key={r.id||i}><b>{r.status==="open"?"Caja abierta":r.status==="closed"?"Caja cerrada":r.status||"Estado no disponible"}</b><span>Apertura: {displayTime(r.opened_at)} · Cierre: {displayTime(r.closed_at)}</span><span>ARS · Esperado: {money(r.expected_amount,"ARS")} · Declarado: {money(r.closing_amount,"ARS")}</span><span>USD · Esperado: {money(r.expected_amount_usd,"USD")} · Declarado: {money(r.closing_amount_usd,"USD")}</span></div>)}</div>:<p className={s.muted}>No hay turnos que coincidan con esta revisión.</p>:<p className={s.muted}>Datos no disponibles.</p>}
 <p className={s.muted}>Los cargos, asientos y cobros no son equivalentes. No se suman monedas ni se acredita conciliación definitiva.</p></details>
}

function Result({row,onOpenReservation}){
 const p=row.payload||{}
 if(row.status==="failed")return <p role="alert">La ejecución falló. Puede volver a intentarse. Código: {p.error_code||"no disponible"}.</p>
 if(row.phase==="summary")return <><p>Preventiva: {STATUS[p.preventive_status]||"Sin registro"} · Revisión del cierre: {STATUS[p.review_status]||"Sin registro"}.</p><Counts counts={p.preventive_counts}/><Counts counts={p.review_counts}/><p className={s.muted}>Cierre contable no verificado.</p></>
 const source=row.phase==="review"?(p.preview||p.review?.snapshot):p
 const counts=source?.counts??source?.issue_counts
 const issues=Array.isArray(source?.issues)?source.issues:[]
 return <><Counts counts={counts}/>{row.phase==="review"&&<p className={s.muted}>Cajas abiertas: {source?.open_cash_sessions??"No disponible"} · Reservas sin habitación: {source?.unassigned_reservations??"No disponible"}. Se revisa el estado actual con la fecha seleccionada como referencia; no reconstruye la situación histórica ni cierra el día contable.</p>}
 {row.phase==="review"&&<FinancialReview source={source}/>}
 {issues.length>0&&<details><summary>Ver incidencias ({issues.length}{source?.truncated?"+":""})</summary><div className={s.issueList}>{issues.map((issue,i)=><div key={i}><b>{label(issue.kind)}</b><span>Reserva {issue.numero_reserva||issue.reservation_id||issue.id||"sin número"}{issue.room_id?" · Habitación "+issue.room_id:""}{issue.payment_id?" · Pago "+issue.payment_id:""}</span>{issue.folio_balance!=null&&<span>{money(issue.folio_balance,issue.currency)}</span>}{(issue.fecha_salida||issue.due)&&<span>Fecha: {displayDate(issue.fecha_salida||issue.due)}</span>}{onOpenReservation&&Number.isSafeInteger(Number(issue.reservation_id||issue.id))&&Number(issue.reservation_id||issue.id)>0&&<button className={s.primary} type="button" onClick={()=>onOpenReservation(Number(issue.reservation_id||issue.id))}>Ver reserva</button>}</div>)}</div></details>}</>
}

function AuditSchedule({propertyId}){
 const [saved,setSaved]=useState(null),[draft,setDraft]=useState(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("")
 const [retry,setRetry]=useState(0),lock=useRef(false)
 const fields=[["preventive_at","Preventiva","12:00","23:59"],["review_at","Revisión nocturna","00:00","05:59"],["summary_at","Informe gerencial","06:00","23:59"]]
 const normalize=data=>({enabled:data.enabled===true,preventive_at:data.preventive_at.slice(0,5),review_at:data.review_at.slice(0,5),summary_at:data.summary_at.slice(0,5)})
 useEffect(()=>{let alive=true;setLoading(true);setSaved(null);setDraft(null);setError("");setNotice("")
  supabase.rpc("hl_night_audit_schedule_settings",{p_property_id:propertyId}).then(({data,error:err})=>{
   if(!alive)return
   if(err?.code==="42501"){setLoading(false);return}
   if(err||data?.property_id!==propertyId)throw err||new Error("Respuesta inválida")
   const times=normalize(data);setSaved(data);setDraft(times)
  }).catch(()=>{if(alive)setError("No se pudo consultar la configuración de horarios.")}).finally(()=>{if(alive)setLoading(false)})
  return()=>{alive=false}
 },[propertyId,retry])
 const changed=!!saved&&!!draft&&(!saved.configured||draft.enabled!==saved.enabled||fields.some(([key])=>draft[key]!==saved[key].slice(0,5)))
 const valid=!!draft&&fields.every(([key,,min,max])=>/^\d{2}:\d{2}$/.test(draft[key])&&draft[key]>=min&&draft[key]<=max)
 async function save(e){
  e.preventDefault()
  if(lock.current||busy||!changed||!valid||(draft.enabled&&!saved.scheduler_live_verified))return
  lock.current=true;setBusy(true);setError("");setNotice("")
  try{
   const {data,error:err}=await supabase.rpc("hl_night_audit_save_schedule",{p_property_id:propertyId,p_enabled:draft.enabled,p_preventive_at:draft.preventive_at,p_review_at:draft.review_at,p_summary_at:draft.summary_at})
   if(err||data?.property_id!==propertyId||data.enabled!==draft.enabled)throw err||new Error("Respuesta inválida")
   setSaved(data);setDraft(normalize(data));setNotice(data.enabled?"Programación guardada y habilitada para revisiones automáticas.":"Horarios guardados. Programación desactivada.")
  }catch{setError("No se confirmó el guardado. Consultá nuevamente los horarios antes de reintentar.");setSaved(null);setDraft(null)}
  finally{lock.current=false;setBusy(false)}
 }
 if(loading)return <p className={s.muted} role="status">Consultando horarios…</p>
 if(!saved||!draft)return error?<section className={s.stage}><p role="alert">{error}</p><button className={s.primary} onClick={()=>setRetry(n=>n+1)}>Volver a consultar</button></section>:null
 return <section className={`${s.stage} ${s.scheduleCard}`}>
 <header><h3>Horarios de auditoría</h3><span className={s.scheduleState} data-enabled={saved.enabled&&saved.scheduler_live_verified}>{saved.enabled?(saved.scheduler_live_verified?"Programación activa":"Servidor sin verificar"):"Programación desactivada"}</span></header>
 <form className={s.scheduleForm} onSubmit={save}>
  <div className={s.scheduleActivation}>
   <button type="button" role="switch" aria-checked={draft.enabled} aria-label="Activar revisiones automáticas" className={`${switchUi.stateToggle} ${s.switchButton}`} data-active={draft.enabled} disabled={busy||(!saved.scheduler_live_verified&&!draft.enabled)} onClick={()=>{setDraft(d=>({...d,enabled:!d.enabled}));setNotice("")}}><span className={switchUi.switchTrack} aria-hidden="true"/></button>
   <div className={s.activationText}><span>Revisiones automáticas</span><small>{draft.enabled!==saved.enabled?"Cambio sin guardar":draft.enabled?"Activadas":"Desactivadas"}</small></div>
  </div>
  <div className={s.scheduleTimes}>{fields.map(([key,title,min,max])=><label key={key}>{title}<input type="time" min={min} max={max} required value={draft[key]} disabled={busy} onChange={e=>{setDraft(d=>({...d,[key]:e.target.value}));setNotice("")}}/></label>)}</div>
  <div className={s.scheduleActions}><button type="submit" className={s.primary} disabled={busy||!changed||!valid||(draft.enabled&&!saved.scheduler_live_verified)}>{busy?"Guardando…":"Guardar horarios"}</button></div>
 </form>
 <div className={s.scheduleFooter}><div className={s.scheduleInfo}><span className={s.healthDot} data-ready={saved.scheduler_live_verified} aria-hidden="true"/><p className={s.muted}>{saved.scheduler_live_verified?"Programador verificado · Horarios locales del hotel.":"Programador sin respuesta reciente. Podés guardar horarios desactivados."}{saved.last_tick_at&&<span> Última revisión: {displayTime(saved.last_tick_at)}{saved.last_error_code?" · Error: "+saved.last_error_code:""}.</span>}</p></div><button type="button" className={controls.secondary} disabled={busy||changed} onClick={()=>setRetry(n=>n+1)}>Actualizar estado</button></div>
 {error&&<p role="alert" className={s.error}>{error}</p>}{notice&&<p role="status">{notice}</p>}
 </section>
}

export default function NightAuditPanel({propertyId,context,canOpenOlivia=false,onOpenReservation}){
 const today=context.local_date
 const [day,setDay]=useState(()=>previousDay(today))
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[busy,setBusy]=useState(""),[refresh,setRefresh]=useState(0),[loadedDay,setLoadedDay]=useState(null)
 const inFlight=useRef(false)
 useEffect(()=>{let alive=true;setLoading(true);setRows([]);setLoadedDay(null);setError("")
  supabase.rpc("hl_night_audit_phase_history",{p_property_id:propertyId,p_date:day}).then(({data,error:err})=>{if(!alive)return;if(err)throw err;if(!Array.isArray(data))throw new Error("Historial inválido");setRows(data);setLoadedDay(day)}).catch(()=>{if(alive)setError("No se pudo consultar el historial. Volvé a intentar.")}).finally(()=>{if(alive)setLoading(false)})
  return()=>{alive=false}
 },[propertyId,day,refresh])
 async function run(phase){
  if(inFlight.current||loading||loadedDay!==day||!day)return
  inFlight.current=true;setBusy(phase);setError("")
  try{const {data,error:err}=await supabase.rpc("hl_night_audit_run_phase",{p_property_id:propertyId,p_phase:phase,p_date:day});if(err||!data?.attempt)throw err||new Error("Respuesta inválida");setLoading(true);setRefresh(x=>x+1);window.dispatchEvent(new CustomEvent("hl:pms-data-updated"))}
  catch{setLoadedDay(null);setError("No se pudo confirmar la ejecución. Consultá el historial antes de reintentar.")}
  finally{inFlight.current=false;setBusy("")}
 }
 const available=day===today?["preventive"]:day<today?["review","summary"]:[]
 const ready=!loading&&loadedDay===day
 const latest=Object.fromEntries(PHASES.map(([phase])=>[phase,ready?rows.find(r=>r.phase===phase):null]))
 return <div className={s.panel}>
  <div className={s.toolbar} data-hl-filterbar><label>Fecha a revisar <input type="date" value={day} max={today} required disabled={!!busy} onChange={e=>{if(e.target.value){setLoading(true);setDay(e.target.value)}}}/></label><button type="button" disabled={loading||!!busy} onClick={()=>{setLoading(true);setRefresh(x=>x+1)}}>Actualizar historial</button></div>
  <p className={s.notice}>Revisiones manuales y programadas. El cierre diario protege el informe de finanzas, sin reemplazar el diario fiscal.</p>
  <AuditSchedule key={propertyId} propertyId={propertyId}/>
  <DailyFinanceClosePanel key={propertyId+":"+day} propertyId={propertyId} day={day} refresh={refresh}/>
  {canOpenOlivia&&<div className={s.toolbar}><button type="button" onClick={()=>window.dispatchEvent(new CustomEvent("hl:starter-ai",{detail:{propertyId,mode:"audit"}}))}>Consultar resumen en OlivIA</button></div>}
  {error&&<p role="alert" className={s.error}>{error}</p>}
  {loading?<p role="status" className={s.muted}>Cargando resultados…</p>:ready?<div className={s.stages}>{PHASES.map(([phase,title])=>{const row=latest[phase];return <article key={phase} className={s.stage}><header><h3>{title}</h3><span className={s.status} data-state={row?.status||"not_recorded"}>{STATUS[row?.status]||"Sin registro"}</span></header>
  {row?<><p className={s.muted}>Intento {row.attempt_no} · {row.execution_mode==="automatic"?"Servidor":"Manual"} · {displayTime(row.captured_at)}</p><Result row={row} onOpenReservation={onOpenReservation}/></>:<p className={s.muted}>Todavía no hay una ejecución registrada para esta fecha.</p>}
  {available.includes(phase)&&<button type="button" className={s.primary} disabled={!!busy} onClick={()=>run(phase)}>{busy===phase?"Ejecutando…":phase==="summary"?"Generar resumen":phase==="review"?"Revisar cierre":"Registrar revisión preventiva"}</button>}
  </article>})}</div>:null}
  {ready&&rows.length>0&&<section className={s.history}><h3>Historial de intentos</h3><p className={s.muted}>Hasta 100 ejecuciones de la fecha seleccionada.</p>{rows.map(r=><div key={r.phase+":"+r.attempt_no}><span>{PHASES.find(([id])=>id===r.phase)?.[1]||r.phase}</span><span>{STATUS[r.status]||r.status}</span><span>#{r.attempt_no} · {r.execution_mode==="automatic"?"Servidor":"Manual"} · {displayTime(r.captured_at)}</span></div>)}</section>}
 </div>
}
