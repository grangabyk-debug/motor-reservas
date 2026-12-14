"use client"

import {useEffect,useRef,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import s from "./nightAudit.module.css"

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
 <h4>Diario contable vigente (sin congelar)</h4>{Array.isArray(ledger)?ledger.length?<dl className={s.counts}>{ledger.map((r,i)=><div key={i}><dt>{r.currency||"Moneda no indicada"} · Debe: {money(r.debit,r.currency)}</dt><dd>Haber: {money(r.credit,r.currency)}</dd></div>)}</dl>:<p className={s.muted}>No hay movimientos registrados en el diario para esta fecha.</p>:<p className={s.muted}>Datos no disponibles.</p>}
 <h4>Turnos de caja consultados</h4>{Array.isArray(cash)?cash.length?<div className={s.issueList}>{cash.map((r,i)=><div key={r.id||i}><b>{r.status==="open"?"Caja abierta":r.status==="closed"?"Caja cerrada":r.status||"Estado no disponible"}</b><span>Apertura: {displayTime(r.opened_at)} · Cierre: {displayTime(r.closed_at)}</span><span>ARS · Esperado: {money(r.expected_amount,"ARS")} · Declarado: {money(r.closing_amount,"ARS")}</span><span>USD · Esperado: {money(r.expected_amount_usd,"USD")} · Declarado: {money(r.closing_amount_usd,"USD")}</span></div>)}</div>:<p className={s.muted}>No hay turnos que coincidan con esta revisión.</p>:<p className={s.muted}>Datos no disponibles.</p>}
 <p className={s.muted}>Los cargos, asientos y cobros no son equivalentes. No se suman monedas ni se acredita conciliación definitiva.</p></details>
}

function Result({row}){
 const p=row.payload||{}
 if(row.status==="failed")return <p role="alert">La ejecución falló. Puede volver a intentarse. Código: {p.error_code||"no disponible"}.</p>
 if(row.phase==="summary")return <><p>Preventiva: {STATUS[p.preventive_status]||"Sin registro"} · Revisión del cierre: {STATUS[p.review_status]||"Sin registro"}.</p><Counts counts={p.preventive_counts}/><Counts counts={p.review_counts}/><p className={s.muted}>Cierre contable no verificado.</p></>
 const source=row.phase==="review"?(p.preview||p.review?.snapshot):p
 const counts=source?.counts??source?.issue_counts
 const issues=Array.isArray(source?.issues)?source.issues:[]
 return <><Counts counts={counts}/>{row.phase==="review"&&<p className={s.muted}>Cajas abiertas: {source?.open_cash_sessions??"No disponible"} · Reservas sin habitación: {source?.unassigned_reservations??"No disponible"}. Esta revisión no cierra el día contable.</p>}
 {row.phase==="review"&&<FinancialReview source={source}/>}
 {issues.length>0&&<details><summary>Ver incidencias ({issues.length}{source?.truncated?"+":""})</summary><div className={s.issueList}>{issues.map((issue,i)=><div key={i}><b>{label(issue.kind)}</b><span>Reserva {issue.numero_reserva||issue.reservation_id||issue.id||"sin número"}{issue.room_id?" · Habitación "+issue.room_id:""}{issue.payment_id?" · Pago "+issue.payment_id:""}</span>{issue.folio_balance!=null&&<span>{money(issue.folio_balance,issue.currency)}</span>}{(issue.fecha_salida||issue.due)&&<span>Fecha: {displayDate(issue.fecha_salida||issue.due)}</span>}</div>)}</div></details>}</>
}

export default function NightAuditPanel({propertyId,context}){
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
  try{const {data,error:err}=await supabase.rpc("hl_night_audit_run_phase",{p_property_id:propertyId,p_phase:phase,p_date:day});if(err||!data?.attempt)throw err||new Error("Respuesta inválida");setLoading(true);setRefresh(x=>x+1)}
  catch{setLoadedDay(null);setError("No se pudo confirmar la ejecución. Consultá el historial antes de reintentar.")}
  finally{inFlight.current=false;setBusy("")}
 }
 const available=day===today?["preventive"]:day<today?["review","summary"]:[]
 const ready=!loading&&loadedDay===day
 const latest=Object.fromEntries(PHASES.map(([phase])=>[phase,ready?rows.find(r=>r.phase===phase):null]))
 return <div className={s.panel}>
  <div className={s.toolbar} data-hl-filterbar><label>Fecha a revisar <input type="date" value={day} max={today} required disabled={!!busy} onChange={e=>{if(e.target.value){setLoading(true);setDay(e.target.value)}}}/></label><button type="button" disabled={loading||!!busy} onClick={()=>{setLoading(true);setRefresh(x=>x+1)}}>Actualizar historial</button></div>
  <p className={s.notice}>Revisiones manuales disponibles en este candidato. El cierre contable efectivo y la programación automática aún no están habilitados.</p>
  {error&&<p role="alert" className={s.error}>{error}</p>}
  {loading?<p role="status" className={s.muted}>Cargando resultados…</p>:ready?<div className={s.stages}>{PHASES.map(([phase,title])=>{const row=latest[phase];return <article key={phase} className={s.stage}><header><h3>{title}</h3><span className={s.status} data-state={row?.status||"not_recorded"}>{STATUS[row?.status]||"Sin registro"}</span></header>
  {row?<><p className={s.muted}>Intento {row.attempt_no} · {displayTime(row.captured_at)}</p><Result row={row}/></>:<p className={s.muted}>Todavía no hay una ejecución registrada para esta fecha.</p>}
  {available.includes(phase)&&<button type="button" className={s.primary} disabled={!!busy} onClick={()=>run(phase)}>{busy===phase?"Ejecutando…":phase==="summary"?"Generar resumen":phase==="review"?"Revisar cierre":"Registrar revisión preventiva"}</button>}
  </article>})}</div>:null}
  {ready&&rows.length>0&&<section className={s.history}><h3>Historial de intentos</h3><p className={s.muted}>Hasta 100 ejecuciones de la fecha seleccionada.</p>{rows.map(r=><div key={r.phase+":"+r.attempt_no}><span>{PHASES.find(([id])=>id===r.phase)?.[1]||r.phase}</span><span>{STATUS[r.status]||r.status}</span><span>#{r.attempt_no} · {displayTime(r.captured_at)}</span></div>)}</section>}
 </div>
}
