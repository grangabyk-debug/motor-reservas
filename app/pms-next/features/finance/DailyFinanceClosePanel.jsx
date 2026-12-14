"use client"

import {useEffect,useRef,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import s from "./nightAudit.module.css"
import controls from "../../components/system/pmsAction.module.css"

const STATUS={closed:"Cerrado",ready:"Listo para cerrar",open:"Día abierto",not_due:"Otra fecha pendiente",cash_open:"Caja pendiente"}
function fmtDate(day){return day?new Intl.DateTimeFormat("es-AR",{dateStyle:"short",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z")):"—"}
function money(value,currency){if(value==null||!currency||!Number.isFinite(Number(value)))return "—";try{return new Intl.NumberFormat("es-AR",{style:"currency",currency,currencyDisplay:"code"}).format(Number(value))}catch{return "—"}}
function Lines({lines}){return <div className={s.issueList}>{lines.map((line,i)=><div key={i}><b>{line.account_code}{line.account_name?" · "+line.account_name:""}</b><span>{line.description||line.source_type} · {line.reference||line.source_id}</span><span>Debe {money(line.debit,line.currency)} · Haber {money(line.credit,line.currency)}</span></div>)}</div>}
function Adjustments({items}){return items.length?<details><summary>Ajustes registrados en esta fecha ({items.length})</summary><div className={s.dailyAdjustments}>{items.map(batch=><section key={batch.original_date+":"+batch.sequence_no}><b>Origen: {fmtDate(batch.original_date)} · Ajuste {batch.sequence_no}</b><Lines lines={batch.lines}/></section>)}</div></details>:null}
export default function DailyFinanceClosePanel({propertyId,day,refresh=0}){
 const [state,setState]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[unavailable,setUnavailable]=useState(false),[confirm,setConfirm]=useState(false),[busy,setBusy]=useState(""),[version,setVersion]=useState(0)
 const lock=useRef(false)
 useEffect(()=>{let active=true;setLoading(true);setState(null);setError("");setConfirm(false);setUnavailable(false)
  supabase.rpc("hl_daily_finance_state",{p_property_id:propertyId,p_date:day}).then(({data,error:err})=>{
   if(!active)return
   if(err?.code==="42501"||err?.code==="PGRST202"){setUnavailable(true);return}
   if(err||data?.property_id!==propertyId||data?.date!==day||!STATUS[data?.status])throw err||new Error("Respuesta inválida")
   setState(data)
  }).catch(()=>{if(active)setError("No se pudo consultar el cierre diario.")}).finally(()=>{if(active)setLoading(false)})
  return()=>{active=false}
 },[propertyId,day,refresh,version])
 async function run(action){
  if(lock.current||loading||state?.date!==day||!state)return
  if(action==="close"&&(!confirm||state.status!=="ready"))return
  if(action==="adjust"&&!state.latest_date)return
  lock.current=true;setBusy(action);setError("");setNotice("")
  try{
   const {data,error:err}=await supabase.rpc("hl_daily_finance_run",{p_property_id:propertyId,p_date:day,p_action:action,p_confirm:true})
   if(err||data?.status!==(action==="close"?"closed":"adjusted"))throw err||new Error("Operación no confirmada")
   setNotice(action==="close"?"Cierre registrado.":Number(data.adjustment_batches)===0?"No se detectaron diferencias nuevas.":data.adjustment_batches+" ajuste(s) registrado(s) el "+fmtDate(data.posting_date)+" (UTC).")
   setVersion(n=>n+1)
  }catch{setState(null);setError("No se confirmó la operación. Consultá el estado antes de reintentar.")}
  finally{lock.current=false;setBusy("");setConfirm(false)}
 }
 if(unavailable)return null
 if(loading)return <p className={s.muted} role="status">Consultando cierre diario…</p>
 const report=state?.report
 return <section className={s.stage} aria-label="Cierre diario de finanzas">
 <header><h3>Cierre diario de finanzas</h3><span className={s.status} data-state={state?.status==="closed"?"recorded":state?.status==="cash_open"?"pending":"not_recorded"}>{STATUS[state?.status]||"Sin verificar"}</span></header>
 <p className={s.muted}>Guarda el diario vigente del PMS por fecha UTC. No es un cierre fiscal ni bloquea reservas, cobros o facturas. Las diferencias posteriores quedan como ajustes, sin reescribir el informe original.</p>
 {state&&<p className={s.muted}>Próximo cierre: {fmtDate(state.next_date)}{state.latest_date?" · Último cierre: "+fmtDate(state.latest_date):" · Primera fecha disponible"}</p>}
 {state?.status==="cash_open"&&<p>Cerrá los turnos de caja pendientes de esta fecha ({state.open_cash_sessions}).</p>}
 {state?.status==="not_due"&&<p>Seleccioná {fmtDate(state.next_date)} para cerrar el siguiente día.</p>}
 {state?.status==="open"&&<p>El día actual queda abierto.</p>}
 {state?.status==="ready"&&<div className={s.dailyConfirm}><label><input type="checkbox" checked={confirm} disabled={!!busy} onChange={e=>setConfirm(e.target.checked)}/> Revisé las incidencias y confirmo el cierre del {fmtDate(day)}.</label><button className={s.primary} type="button" disabled={!confirm||!!busy} onClick={()=>run("close")}>{busy==="close"?"Cerrando…":"Cerrar día"}</button></div>}
 {state?.status==="closed"&&report&&<><p className={s.muted}>Informe protegido · {new Intl.DateTimeFormat("es-AR",{dateStyle:"short",timeStyle:"short",timeZone:"UTC"}).format(new Date(report.closed_at))} UTC</p>{report.totals.length?<dl className={s.counts}>{report.totals.map(row=><div key={row.currency}><dt>{row.currency} · {row.lines} líneas</dt><dd>Debe {money(row.debit,row.currency)} · Haber {money(row.credit,row.currency)}</dd></div>)}</dl>:<p>Cierre sin movimientos en el diario.</p>}<details><summary>Movimientos originales ({report.original_lines.length})</summary><Lines lines={report.original_lines}/></details></>}
 {state&&<Adjustments items={state.adjustments||[]}/>}
 {state?.latest_date&&<p className={s.muted}>Actualizar ajustes revisa los cierres anteriores y registra las diferencias detectadas en {fmtDate(state.posting_date)} (UTC). También se ejecuta al cerrar el siguiente día.</p>}
 {error&&<p className={s.error} role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <div className={s.dailyActions}>{state?.latest_date&&<button className={controls.secondary} type="button" disabled={!!busy} onClick={()=>run("adjust")}>{busy==="adjust"?"Registrando…":"Actualizar ajustes"}</button>}<button className={controls.secondary} type="button" disabled={!!busy} onClick={()=>setVersion(n=>n+1)}>Consultar estado</button></div>
 </section>
}
