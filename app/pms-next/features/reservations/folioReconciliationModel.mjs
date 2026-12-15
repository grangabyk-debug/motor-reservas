import{validPayment,netPayment}from"../../../pms-shared/core/paymentStatus.mjs"
const cents=v=>Math.round(Number(v||0)*100)
const eq=(a,b)=>String(a)===String(b)
// Conservative recovery for a replaced single-room lodging charge. Never create
// a payment, transfer across payers or modify a documented/refunded account.
export function planReplacedLodgingCredit({reservation,folios=[],items=[],payments=[],allocations=[],documents=[]}){
 const currency=reservation?.moneda||"ARS"
 if(!reservation?.id||reservation.no_show||["cancelada","finalizada","fusionada"].includes(reservation.estado)||documents.length||payments.length!==1)return null
 const p=payments[0],entries=p.charge_allocations
 if(!validPayment(p)||cents(p.refunded_amount)!==0||p.moneda!==currency||!Array.isArray(entries)||entries.length!==1||cents(entries[0].amount)!==cents(netPayment(p))||cents(netPayment(p))<=0)return null
 const old=items.find(i=>eq(i.id,entries[0].folio_item_id))
 if(!old||old.status!=="void"||old.source_type!=="lodging"||old.invoice_document_id||old.currency!==currency)return null
 const active=items.filter(i=>i.status==="active"),lodging=active.filter(i=>i.source_type==="lodging")
 if(lodging.length!==1||!eq(lodging[0].room_id,reservation.habitacion_id)||eq(lodging[0].folio_id,old.folio_id)||active.some(i=>i.invoice_document_id||i.currency!==currency||cents(i.total)<=0)||active.reduce((n,i)=>n+cents(i.total),0)!==cents(reservation.precio_total))return null
 const dest=lodging[0],src=folios.find(f=>eq(f.id,old.folio_id)),target=folios.find(f=>eq(f.id,dest.folio_id))
 if(!src||!target||src.status!=="open"||target.status!=="open"||src.folio_type!=="room"||target.folio_type!=="room"||src.currency!==currency||target.currency!==currency||src.payer_type!=="guest"||target.payer_type!=="guest"||!src.payer_name||src.payer_name!==target.payer_name)return null
 if(active.some(i=>!eq(i.folio_id,src.id)&&!eq(i.id,dest.id)))return null
 if(allocations.length!==1||!eq(allocations[0].payment_id,p.id)||!eq(allocations[0].folio_id,src.id)||allocations[0].currency!==currency||cents(allocations[0].amount)!==cents(p.monto))return null
 const remain=active.filter(i=>eq(i.folio_id,src.id)),sourceDue=remain.reduce((sum,i)=>sum+cents(i.total),0),move=cents(p.monto)-sourceDue
 if(move<=0||move>cents(dest.total))return null
 const next=[...remain.map(i=>({folio_item_id:i.id,amount:cents(i.total)/100})),{folio_item_id:dest.id,amount:move/100}]
 return {paymentId:p.id,prior:entries,amount:Number(p.monto),currency,sourceId:src.id,sourceLabel:src.label,targetId:target.id,targetLabel:target.label,transfer:move/100,sourceApplied:sourceDue/100,pending:(cents(dest.total)-move)/100,next}
}
