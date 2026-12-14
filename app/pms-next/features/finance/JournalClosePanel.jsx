"use client"

import {useEffect,useRef,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import s from "./nightAudit.module.css"
import controls from "../../components/system/pmsAction.module.css"

const STATUS={not_configured:"Sin iniciar",before_start:"Anterior al inicio",out_of_sequence:"Fecha fuera de secuencia",current_day:"Día abierto",period_closed:"Período mensual cerrado",operational_pending:"Pendientes operativos",source_incomplete:"Conciliación pendiente",ready:"Listo para cerrar diario",journal_closed:"Diario cerrado"}
const BLOCKERS={payments:"Cobros existentes",documents:"Documentos existentes",expenses:"Gastos existentes",cash_movements:"Movimientos de caja existentes",cash_sessions:"Turnos de caja existentes",deposits:"Depósitos existentes",prior_folio_items:"Cargos anteriores",prior_stays:"Estadías anteriores",ledger_history:"Diario histórico",accrual_unverified:"Devengamiento sin conciliar",active_folio_items_without_daily_posting:"Cargos sin contabilizar",deposit_refund_or_release_requires_evidence:"Resoluciones de depósito pendientes",deposit_missing_receipt:"Depósitos sin registro de recepción",confirmed_payment_missing_journal:"Cobros sin asiento",fx_settlement_unverified:"Liquidación multimoneda sin conciliar",invalid_payment_amount:"Importes de pago inválidos",expense_missing_or_incomplete_journal:"Gastos sin asiento completo",cash_missing_or_incomplete_journal:"Caja sin asiento completo",deposit_refund_unverified:"Reintegros de depósito sin conciliar",journal_not_balanced:"Diario sin balance"}
function dateLabel(day){if(!day)return "—";return new Intl.DateTimeFormat("es-AR",{dateStyle:"short",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"))}
function amount(value,currency){if(value==null||!currency||!Number.isFinite(Number(value)))return "—";try{return new Intl.NumberFormat("es-AR",{style:"currency",currency,currencyDisplay:"code"}).format(Number(value))}catch{return "—"}}
function blockers(value){return Object.entries(value||{}).filter(([,n])=>Number(n)>0)}
function Blockers({value}){const rows=blockers(value);return rows.length?<dl className={s.counts}>{rows.map(([key,n])=><div key={key}><dt>{BLOCKERS[key]||"Control pendiente"}</dt><dd>{n}</dd></div>)}</dl>:null}
function ClosedReport({report}){
 const rows=Array.isArray(report?.totals)?report.totals:null
 const day=report?.days?.[0]
 if(report?.status!=="journal_closed"||!rows||!day)return <p role="alert">El servidor no devolvió el informe cerrado. Volvé a consultarlo.</p>
 const journal=day.journal||{}
 const source=Array.isArray(journal.source_lines)?journal.source_lines:[]
 const adjustments=Array.isArray(journal.corrections)?journal.corrections:[]
 return <>
 <p className={s.muted}>Cierre registrado: {day.closed_at?new Intl.DateTimeFormat("es-AR",{dateStyle:"short",timeStyle:"short",timeZone:"UTC"}).format(new Date(day.closed_at))+" UTC":"—"}. Los ajustes posteriores se registran en su fecha de contabilización.</p>
 {rows.length?<dl className={s.counts}>{rows.map(row=><div key={row.currency}><dt>{row.currency} · {row.lines} líneas</dt><dd>Debe {amount(row.debit,row.currency)} · Haber {amount(row.credit,row.currency)}</dd></div>)}</dl>:<p>El diario de esta fecha se cerró sin movimientos.</p>}
 <details><summary>Asientos originales ({source.length})</summary><div className={s.issueList}>{source.map((line,i)=><div key={i}><b>{line.account_code} · {line.account_name||"Cuenta contable"}</b><span>{line.description||line.source_type} · {line.reference||line.source_id}</span><span>Debe {amount(line.debit,line.currency)} · Haber {amount(line.credit,line.currency)}</span></div>)}</div></details>
 {adjustments.length>0&&<details><summary>Ajustes contabilizados en esta fecha ({adjustments.length})</summary><div className={s.issueList}>{adjustments.map((batch,i)=><div key={i}><b>Origen: {dateLabel(batch.original_date)}</b>{(batch.lines||[]).map((line,j)=><span key={j}>{line.account_code} · Debe {amount(line.debit,line.currency)} · Haber {amount(line.credit,line.currency)}</span>)}</div>)}</div></details>}
 </>
}
export default function JournalClosePanel({propertyId,day,refresh=0}){
 const [state,setState]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[unavailable,setUnavailable]=useState(false),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false),[version,setVersion]=useState(0)
 const inFlight=useRef(false)
 useEffect(()=>{let live=true;setLoading(true);setState(null);setError("");setConfirmed(false);setUnavailable(false)
  supabase.rpc("hl_night_audit_journal_state",{p_property_id:propertyId,p_date:day}).then(({data,error:err})=>{
   if(!live)return
   if(err?.code==="42501"||err?.code==="PGRST202"){setUnavailable(true);return}
   if(err||data?.property_id!==propertyId||data?.date!==day||!STATUS[data?.status])throw err||new Error("Respuesta inválida")
   setState(data)
  }).catch(()=>{if(live)setError("No se pudo consultar el diario protegido.")}).finally(()=>{if(live)setLoading(false)})
  return()=>{live=false}
 },[propertyId,day,refresh,version])
 async function act(){
  if(inFlight.current||!confirmed||loading||!state||state.date!==day)return
  const starting=state.status==="not_configured"&&state.can_start===true
  if(!starting&&state.status!=="ready")return
  inFlight.current=true;setBusy(true);setError("")
  try{
   const {data,error:err}=starting?await supabase.rpc("hl_night_audit_start_empty_journal",{p_property_id:propertyId,p_confirm_zero:true}):await supabase.rpc("hl_night_audit_confirm_journal",{p_property_id:propertyId,p_date:day,p_confirm:true})
   if(err||(!data?.started&&!data?.journal_closed))throw err||new Error("Operación no confirmada")
   setVersion(n=>n+1);window.dispatchEvent(new CustomEvent("hl:pms-data-updated"))
  }catch{setState(null);setError("No se confirmó la operación. Actualizá el estado antes de volver a intentarla.")}
  finally{inFlight.current=false;setBusy(false);setConfirmed(false)}
 }
 if(unavailable)return null
 if(loading)return <p className={s.muted} role="status">Consultando diario protegido…</p>
 const starting=state?.status==="not_configured"&&state.can_start===true
 const canAct=starting||state?.status==="ready"
 return <section className={s.stage} aria-label="Diario contable protegido">
 <header><h3>Diario contable protegido</h3><span className={s.status} data-state={state?.status==="journal_closed"?"recorded":state?.status==="source_incomplete"?"pending":"not_recorded"}>{STATUS[state?.status]||"Sin verificar"}</span></header>
 <p className={s.muted}>Diario por fecha y moneda. El cierre de este registro no equivale al cierre contable integral del PMS.</p>
 {state?.first_date&&<p className={s.muted}>Inicio: {dateLabel(state.first_date)} · Próxima fecha: {dateLabel(state.next_date)}</p>}
 {state?.status==="not_configured"&&<><p>{starting?"La propiedad no tiene movimientos anteriores detectados. El titular puede iniciar el diario desde hoy.":"La apertura requiere autorización del titular y conciliación de los saldos anteriores, si existen."}</p><Blockers value={state.opening_blockers}/></>}
 {state?.status==="operational_pending"&&<p>Resolvé llegadas, salidas, asignación de habitaciones y cajas abiertas antes de volver a consultar.</p>}
 {state?.status==="out_of_sequence"&&<p>Seleccioná {dateLabel(state.next_date)} para continuar sin saltar días.</p>}
 {state?.status==="before_start"&&<p>La fecha es anterior a la puesta en marcha. No se reconstruyen datos históricos.</p>}
 {state?.status==="current_day"&&<p>El día actual permanece abierto.</p>}
 {state?.status==="period_closed"&&<p>El período contable mensual no está abierto.</p>}
 {state?.status==="source_incomplete"&&<><p>Hay movimientos pendientes de conciliación. El servidor no permitirá cerrar el diario.</p><Blockers value={state.blockers}/></>}
 {state?.status==="journal_closed"&&<ClosedReport report={state.report}/>}
 {canAct&&<div className={s.journalConfirm}><label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/><span>{starting?"Confirmo que no hay saldos contables anteriores que incorporar.":"Confirmo cerrar el diario de "+dateLabel(day)+". Los asientos originales quedarán protegidos."}</span></label><button type="button" className={s.primary} disabled={!confirmed||busy} onClick={act}>{busy?"Procesando…":starting?"Iniciar diario":"Cerrar diario"}</button></div>}
 {error&&<p role="alert" className={s.error}>{error}</p>}
 <div className={s.journalActions}><button type="button" className={controls.secondary} disabled={busy} onClick={()=>setVersion(n=>n+1)}>Consultar estado</button></div>
 </section>
}
