"use client"
import{useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{confirmPms}from"../../core/pmsConfirm"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{planReplacedLodgingCredit}from"./folioReconciliationModel.mjs"
import{money}from"./folioDisplayUtils.mjs"
import s from"./reservationFolioBilling.module.css"

export default function FolioReconciliation({plan,propertyId,reservationId,disabled,onReconciled}){
 const[busy,setBusy]=useState(false),[error,setError]=useState("")
 if(!plan)return null
 const fmt=n=>money(n,plan.currency)
 async function apply(){
  if(busy||disabled||!await confirmPms(`Se trasladarán ${fmt(plan.transfer)} del pago de alojamiento a ${plan.targetLabel}. Los extras pendientes de ${plan.sourceLabel} (${fmt(plan.sourcePending)}) no se consideran pagados. Saldo de alojamiento: ${fmt(plan.targetPending)}. Saldo total: ${fmt(plan.pending)}. No se registra un cobro nuevo.`,{title:"Conciliar pago anterior",accept:"Conciliar"}))return
  setBusy(true);setError("")
  try{
   const [r,f,i,p,a,d]=await Promise.all([
    supabase.from("reservas").select("id,habitacion_id,precio_total,moneda,estado,no_show").eq("property_id",propertyId).eq("id",reservationId).single(),
    ...[["hotel_folios","id,label,payer_type,payer_name,currency,status,folio_type","reservation_id"],["hotel_folio_items","id,folio_id,room_id,source_type,status,total,currency,invoice_document_id","reservation_id"],["pagos","id,monto,moneda,estado,refunded_amount,charge_allocations","reserva_id"],["hotel_folio_payment_allocations","folio_id,payment_id,amount,currency","reservation_id"],["hotel_finance_documents","id","reservation_id"]].map(([table,cols,key])=>supabase.from(table).select(cols).eq("property_id",propertyId).eq(key,reservationId))
   ])
   for(const row of [r,f,i,p,a,d])if(row.error)throw row.error
   const fresh=planReplacedLodgingCredit({reservation:r.data,folios:f.data,items:i.data,payments:p.data,allocations:a.data,documents:d.data})
   const signature=v=>v&&JSON.stringify([v.paymentId,v.amount,v.currency,v.sourceId,v.targetId,v.transfer,v.sourcePending,v.targetPending,v.pending,v.next.slice().sort((a,b)=>String(a.folio_item_id).localeCompare(String(b.folio_item_id))),v.prior])
   if(!fresh||signature(fresh)!==signature(plan))throw Error("La cuenta cambió. Actualizá el folio antes de conciliar.")
   // Existing item-allocation trigger validates active charges and rebuilds both
   // ledgers atomically. Existing RLS/period locks remain in force.
   const written=await supabase.from("pagos").update({charge_allocations:fresh.next}).eq("property_id",propertyId).eq("reserva_id",reservationId).eq("id",fresh.paymentId).eq("monto",fresh.amount).eq("moneda",fresh.currency).eq("estado",p.data[0].estado).eq("refunded_amount",0).eq("charge_allocations",JSON.stringify(fresh.prior)).select("id").single()
   if(written.error||!written.data)throw written.error||Error("No se confirmó la conciliación.")
   await onReconciled(fresh.targetId)
   window.dispatchEvent(new CustomEvent("hl:pms-data-updated",{detail:{propertyId,tables:["pagos","hotel_folio_payment_allocations","hotel_folio_item_payment_allocations"]}}))
   notifyPms("Pago anterior conciliado. No se generó un cobro nuevo.")
  }catch(err){setError(err?.message||"No se pudo conciliar el pago.")}finally{setBusy(false)}
 }
 return <section className={s.reconcileNotice} role="status"><b>Hay un pago anterior asignado a un alojamiento anulado.</b><p>Trasladá {fmt(plan.transfer)} del alojamiento anterior a {plan.targetLabel}, sin aplicarlo a los extras. Quedarán pendientes {fmt(plan.targetPending)} de alojamiento y {fmt(plan.sourcePending)} de otros cargos. Total: {fmt(plan.pending)}. No modifica el dinero recibido.</p><button type="button" disabled={disabled||busy} onClick={apply}>{busy?"Conciliando…":"Conciliar pago anterior"}</button>{error&&<p role="alert">{error}</p>}</section>
}
