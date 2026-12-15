"use client"
import{useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{money}from"./folioDisplayUtils.mjs"
import s from"./folioLedger.module.css"
export function canReverseManualPayment(p,reservation,property,documents){
 return !!p&&["owner","manager","admin"].includes(property?.role)&&["confirmada","alojado","pendiente"].includes(reservation.estado)&&!reservation.no_show&&p.source==="manual"&&!p.provider&&["confirmado","aprobado"].includes(p.estado)&&p.moneda===p.payment_currency&&Number(p.payment_amount)===Number(p.monto)&&Number(p.fx_rate)===1&&Number(p.monto)>Number(p.refunded_amount||0)&&Array.isArray(p.charge_allocations)&&p.charge_allocations.length>0&&!documents.some(d=>d.status!=="void")&&["efectivo","cash","transferencia","transferencia bancaria","cheque","tarjeta de débito","tarjeta de crédito","debito","credito"].includes(String(p.metodo||"").trim().toLowerCase())
}
export default function FolioPaymentReversal({payment,mode,onCancel,onSaved}){
 const remaining=Math.round((Number(payment.monto)-Number(payment.refunded_amount||0))*100)/100
 const[amount,setAmount]=useState(String(remaining)),[reason,setReason]=useState(""),[ack,setAck]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState("")
 const lock=useRef(false),fullOnly=mode==="void"||payment.charge_allocations.length!==1
 const valid=Number.isFinite(Number(amount))&&Number(amount)>0&&Number(amount)<=remaining&&Math.abs(Number(amount)*100-Math.round(Number(amount)*100))<.00001&&(!fullOnly||Number(amount)===remaining)&&reason.trim().length>=8&&ack
 async function save(){if(lock.current||!valid)return;lock.current=true;setSaving(true);setError("");try{const r=await supabase.rpc("hl_reverse_manual_payment_v2",{p_payment_id:Number(payment.id),p_expected_refunded:Number(payment.refunded_amount||0),p_amount:Number(amount),p_action:mode,p_reason:reason.trim()});if(r.error)throw r.error;await onSaved()}catch(e){setError(e?.message||"No se pudo confirmar la operación.")}finally{lock.current=false;setSaving(false)}}
 return <section className={s.managementFields} aria-label="Reversión manual">
 <h3>{mode==="void"?"Anular registro erróneo":"Registrar devolución realizada"}</h3>
 <p>Disponible: <b>{money(remaining,payment.moneda)}</b>. {mode==="void"?"Se conserva el registro original y se revierte su efecto contable.":"Registrá únicamente dinero que ya fue devuelto por el medio correspondiente."} No se envía ninguna orden a una pasarela.</p>
 <label>Importe<input type="number" min=".01" max={remaining} step=".01" value={amount} disabled={saving||fullOnly} onChange={e=>{setAmount(e.target.value);setAck(false)}}/></label>
 {fullOnly&&mode!=="void"&&<p className={s.caption}>Este pago tiene varios conceptos; sólo se admite devolver el saldo completo.</p>}
 <label>Motivo<textarea rows={3} maxLength={500} disabled={saving} value={reason} onChange={e=>{setReason(e.target.value);setAck(false)}}/></label>
 <label className={s.moveItem}><input type="checkbox" checked={ack} disabled={saving} onChange={e=>setAck(e.target.checked)}/> {mode==="void"?"Confirmo que el registro original fue erróneo.":"Confirmo que el dinero fue devuelto."}</label>
 {error&&<p role="alert" className={s.error}>{error}</p>}
 <div className={s.totalRow}><button type="button" disabled={saving} onClick={onCancel}>Cancelar</button><button type="button" className={s.primary} disabled={saving||!valid} onClick={save}>{saving?"Guardando…":mode==="void"?"Anular registro":"Registrar devolución"}</button></div>
 </section>
}
