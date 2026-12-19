"use client"
import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {advanceDraft,advanceStatus,calculateAdvance,currencyText,dateText,singleLodgingFolio} from "./advance.mjs"
import s from "./advance.module.css"

export default function AdvancePanel({propertyId,reservation,folios,items,payments,onRegister,disabled}){
 const [data,setData]=useState(null),[error,fail]=useState(""),[revision,refresh]=useState(0)
 const rid=Number(reservation.id)
 useEffect(()=>{
  let live=true
  fail("")
  async function load(){
   const result=await supabase.rpc("hl_starter_advance",{pid:propertyId,rid,op:"read",arg:{}})
   if(!live)return
   if(result.error?.code==="42501"){setData(null);return}
   if(result.error)throw result.error
   setData(result.data)
  }
  load().catch(()=>{if(live){setData(null);fail("No pudimos consultar la seña.")}})
  return ()=>{live=false}
 },[propertyId,rid,reservation.estado,reservation.fecha_entrada,reservation.precio_total,items,payments,revision])
 if(error)return <div className={s.bar} role="alert">{error} <button type="button" onClick={()=>refresh(n=>n+1)}>Actualizar</button></div>
 if(!data?.eligible||(!data.active&&data.available<=0))return null
 const folio=singleLodgingFolio(folios,items,data.currency)
 return <AdvanceForm key={[data.version,data.currency,data.total,data.covered,data.available,data.arrival,data.today].join("/")}
  {...{data,disabled,onRegister,propertyId,rid,folio}} number={reservation.numero_reserva||rid}
  onSaved={setData} onRefresh={()=>refresh(n=>n+1)} />
}

export function AdvanceForm({data,disabled,onRegister,propertyId,rid,folio,number,onSaved,onRefresh}){
 const [draft,edit]=useState(()=>advanceDraft(data)),[mode,change]=useState("view"),[busy,setBusy]=useState(false)
 const [error,fail]=useState(""),[alias,setAlias]=useState(""),[copied,mark]=useState(false)
 const {label,pending,review,expired}=advanceStatus(data),{active,currency,due,covered,amount,available}=data
 const quote=calculateAdvance(data,draft),fmt=n=>currencyText(n,currency)
 const editable=!active||mode==="edit",locked=busy||disabled
 const patch=values=>{fail("");edit(d=>({...d,...values}))}
 const message="Para completar la seña de la reserva "+number+", transferí "+fmt(pending)+" hasta el "+dateText(due)+" inclusive."+(alias.trim()?" Usá el alias o CBU "+alias.trim()+".":"")+" Por favor, compartinos el comprobante. ¡Gracias!"
 async function save(op){
  if(locked||(op==="save"&&quote.error))return
  setBusy(true);fail("")
  try{
   const {version,total,arrival}=data
   const arg={version,total,arrival,covered,available,currency,amount:quote.amount,due:draft.due}
   const result=await supabase.rpc("hl_starter_advance",{pid:propertyId,rid,op,arg})
   if(result.error)throw result.error
   onSaved(result.data)
  }catch{fail("No se guardó la solicitud. Actualizá para revisar el saldo y las fechas.")}
  finally{setBusy(false)}
 }
 async function copy(){
  if(locked)return
  fail("");setBusy(true)
  try{
   const {data:fresh,error}=await supabase.rpc("hl_starter_advance",{pid:propertyId,rid,op:"read",arg:{}})
   if(error||!fresh?.eligible||fresh.version!==data.version||fresh.currency!==currency||fresh.covered!==covered||fresh.today!==data.today||advanceStatus(fresh).review)throw Error()
   await navigator.clipboard.writeText(message);mark(true)
  }catch{fail("No pudimos copiar. Actualizá la solicitud y revisá los permisos del portapapeles.")}
  finally{setBusy(false)}
 }
 return <details className={s.bar}>
  <summary>
   <strong>Seña y anticipos</strong>
   <span className={s.pill} data-state={label}>{label}</span>
   <span className={s.note}>{active&&!review?(pending?fmt(pending)+" por cubrir · "+(expired?"Venció el ":"Vence el ")+dateText(due):fmt(amount)+" acreditados"):review?"Cambiaron los datos de la reserva":data.percent?"Política del hotel · "+data.percent+" %":"Antes del ingreso"}</span>
   <b><span>{active?"Ver detalle":"Preparar seña"}</span></b>
  </summary>
  <div className={s.body}>
   <div className={s.stats}>
    <div>Reserva<strong>{fmt(data.total)}</strong></div>
    <div>Acreditado al alojamiento<strong>{fmt(covered)}</strong></div>
    <div>{editable?"A solicitar":"Seña acordada"}<strong>{editable?quote.error?"—":fmt(quote.missing):data.same_currency?fmt(amount):"Revisar moneda"}</strong></div>
   </div>
   {editable?<><div className={s.fields}>
    <label>Calcular por<select disabled={locked} value={draft.mode} onChange={e=>patch({mode:e.target.value,value:""})}><option value="fixed">Monto fijo</option><option value="percent">Porcentaje del total</option></select></label>
    <label>{draft.mode==="fixed"?"Seña total ("+currency+")":"Seña total (%)"}<input inputMode="decimal" autoComplete="off" disabled={locked} placeholder={draft.mode==="fixed"?"0,00":"0"} value={draft.value} onChange={e=>patch({value:e.target.value})}/></label>
    <label>Vencimiento<input disabled={locked} type="date" min={data.today} max={data.arrival} value={draft.due} onChange={e=>patch({due:e.target.value})}/></label>
   </div>
   <p>Se descuenta lo ya acreditado. Podés solicitar hasta {fmt(available)} más. Guardar no registra un pago ni envía mensajes.</p>
   {draft.value&&quote.error&&<p role="alert">{quote.error}</p>}
   <div className={s.actions}><button type="button" className={s.primary} disabled={locked||!!quote.error} onClick={()=>save("save")}>{busy?"Guardando…":"Guardar solicitud"}</button>
    {active&&<button type="button" disabled={locked} onClick={()=>{edit(advanceDraft(data));change("view");fail("")}}>Volver</button>}</div>
   </>:mode==="cancel"?<>
    <p>¿Anular la solicitud de seña? La reserva y los pagos registrados se mantienen.</p>
    <div className={s.actions}><button type="button" disabled={locked} onClick={()=>change("view")}>Volver</button><button type="button" disabled={locked} onClick={()=>save("cancel")}>Sí, anular solicitud</button></div>
   </>:<>
    {review?<p role="alert">Revisá el monto, la moneda y la fecha antes de volver a solicitar la seña.</p>:pending?<>
     {expired?<p>El plazo terminó. Actualizá el vencimiento para preparar otro mensaje.</p>:<>
      <label>Alias o CBU para la transferencia (opcional)<input placeholder="Solo para este mensaje" disabled={locked} value={alias} maxLength={60} onChange={e=>{mark(false);setAlias(e.target.value)}}/></label>
      <p className={s.message}>{message}</p>
     </>}
     {!folio&&<p>Registrá el anticipo en el folio que corresponda y aplicalo al alojamiento.</p>}
    </>:<p>La seña está cubierta. {reservationHint(data)}</p>}
    <div className={s.actions}>
     {!!pending&&!review&&folio&&<button type="button" disabled={locked} className={s.primary} onClick={()=>onRegister(folio,{...data,pending})}>Registrar anticipo</button>}
     {!!pending&&!review&&!expired&&<button type="button" disabled={locked} onClick={copy}>{copied?"Mensaje copiado":"Copiar mensaje"}</button>}
     {available>0&&<button type="button" disabled={locked} onClick={()=>change("edit")}>Ajustar seña</button>}
     {(pending>0||review)&&<button type="button" disabled={locked} onClick={()=>change("cancel")}>Anular solicitud</button>}
    </div>
   </>}
   {error&&<div className={s.actions} role="alert">{error}<button type="button" disabled={locked} onClick={onRefresh}>Actualizar</button></div>}
  </div>
 </details>
}
function reservationHint(data){
 return data.available>0?"Quedan "+currencyText(data.available,data.currency)+" de alojamiento. Revisá el estado de la reserva.":"Revisá el estado de la reserva y el saldo del folio."
}
