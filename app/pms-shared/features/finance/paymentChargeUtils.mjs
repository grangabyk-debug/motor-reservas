import{normalize,validPayment,paidTotal,netPayment,reservationAmounts}from"../../core/paymentStatus.mjs"
export{normalize,validPayment,paidTotal}
const cents=value=>Math.round((Number(value)||0)*100)
const nonnegative=value=>Math.max(0,cents(value))
export const roundMoney=value=>cents(value)/100
const idOf=value=>String(value??"")
const compare=(a,b)=>String(a.created_at||"").localeCompare(String(b.created_at||""))||idOf(a.id).localeCompare(idOf(b.id))

// Historical allocations remain immutable. Carry their net value into the
// current reservation, never write a new payment or alter past allocations.
export function buildChargeLines(items=[],allocations=[],payments=[],reservationTotal=0){
  const ordered=(items||[]).filter(Boolean).slice().sort(compare)
  const historical=new Map(ordered.map(item=>[idOf(item.id),item]))
  const active=ordered.filter(item=>item.status==="active")
  let discount=active.reduce((sum,item)=>sum+Math.max(0,-cents(item.total)),0)
  const lines=[]
  for(const item of active){
    const raw=nonnegative(item.total)
    const reduction=Math.min(raw,discount);discount-=reduction
    const amount=raw-reduction
    if(amount>0)lines.push({id:idOf(item.id),folioId:item.folio_id,sourceKey:item.source_key||"",name:item.description||"Cargo",detail:item.detail||item.service_date||"",currency:item.currency||"ARS",sourceType:item.source_type||"charge",createdAt:item.created_at||"",_amount:amount,_paid:0,_carried:0})
  }
  // Reconcile ordinary cent rounding only, not large discrepancies.
  const delta=nonnegative(reservationTotal)-lines.reduce((sum,line)=>sum+line._amount,0)
  if(lines.length&&Math.abs(delta)<=1&&lines[lines.length-1]._amount+delta>=0)lines[lines.length-1]._amount+=delta
  const current=new Map(lines.map(line=>[line.id,line]))
  const byPayment=new Map()
  for(const allocation of allocations||[]){const key=idOf(allocation.payment_id);if(!byPayment.has(key))byPayment.set(key,[]);byPayment.get(key).push(allocation)}
  const credits=[]
  const take=(line,amount,carried=false)=>{if(!line||amount<=0)return 0;const used=Math.min(amount,line._amount-line._paid);line._paid+=used;if(carried)line._carried+=used;return used}
  // Respect active explicit allocations before applying unassigned credits;
  // each payment contributes at most its confirmed net value after refunds.
  for(const payment of (payments||[]).filter(validPayment).slice().sort(compare)){
    let available=nonnegative(netPayment(payment))
    const rows=(byPayment.get(idOf(payment.id))||[]).slice().sort((a,b)=>idOf(a.folio_item_id).localeCompare(idOf(b.folio_item_id)))
    for(const row of rows){
      const reserved=Math.min(available,nonnegative(row.amount));available-=reserved
      const itemId=idOf(row.folio_item_id),applied=take(current.get(itemId),reserved)
      if(reserved>applied)credits.push({amount:reserved-applied,source:historical.get(itemId)})
    }
    if(available>0)credits.push({amount:available,source:null})
  }
  // A replacement lodging line can move to a different room/folio. Prefer
  // exact source, same type in same folio, then same type in this reservation.
  for(const credit of credits){
    let left=credit.amount;const source=credit.source
    const candidates=source?[
      ...lines.filter(line=>source.source_key&&line.sourceKey===source.source_key),
      ...lines.filter(line=>line.sourceType===source.source_type&&line.folioId===source.folio_id),
      ...lines.filter(line=>line.sourceType===source.source_type),
      ...lines
    ]:lines
    for(const line of new Set(candidates)){left-=take(line,left,true);if(left<=0)break}
  }
  return lines.filter(line=>line._amount>0).map(({_amount,_paid,_carried,...line})=>({...line,amount:_amount/100,paid:_paid/100,carriedPaid:_carried/100,remaining:(_amount-_paid)/100}))
}
export function selectedBalance(lines,selectedIds){return (lines||[]).reduce((sum,line)=>selectedIds?.has(idOf(line.id))?sum+nonnegative(line.remaining):sum,0)/100}
export function accountChargeBalance(lines,total,payments){
  const expected=Math.max(0,nonnegative(total)-nonnegative(paidTotal(payments)))
  const lineTotal=(lines||[]).reduce((sum,line)=>sum+nonnegative(line.amount),0)
  const due=(lines||[]).reduce((sum,line)=>sum+nonnegative(line.remaining),0)
  return{pending:expected/100,chargePending:due/100,consistent:lineTotal===nonnegative(total)&&due===expected}
}
export function allocatePaymentParts(lines,selectedIds,partAmounts){
  const selected=(lines||[]).filter(line=>selectedIds?.has(idOf(line.id)))
  const remaining=new Map(selected.map(line=>[idOf(line.id),nonnegative(line.remaining)]))
  return(partAmounts||[]).map(raw=>{
    let left=nonnegative(raw);const result=[]
    for(const line of selected){const id=idOf(line.id),take=Math.min(remaining.get(id)||0,left);if(take>0){result.push({folio_item_id:id,amount:take/100});remaining.set(id,remaining.get(id)-take);left-=take}if(left===0)break}
    if(left>0)throw new Error("El importe supera el saldo de los cargos seleccionados.")
    return result
  })
}
export async function verifyFreshChargeBalance(client,propertyId,reservationId,total,paid,lines,currency,wasNoShow=false){
  const [r,p,i,a]=await Promise.all([
    client.from("reservas").select("precio_total,moneda,estado,no_show,no_show_penalty_amount,no_show_penalty_status").eq("property_id",propertyId).eq("id",Number(reservationId)).single(),
    client.from("pagos").select("id,monto,estado,refunded_amount,created_at").eq("property_id",propertyId).eq("reserva_id",Number(reservationId)),
    client.from("hotel_folio_items").select("id,folio_id,source_type,source_key,description,detail,service_date,total,currency,status,created_at").eq("property_id",propertyId).eq("reservation_id",Number(reservationId)),
    client.from("hotel_folio_item_payment_allocations").select("folio_item_id,payment_id,amount").eq("property_id",propertyId).eq("reservation_id",Number(reservationId))
  ])
  for(const result of [r,p,i,a])if(result.error)throw result.error
  const freshTotal=reservationAmounts(r.data).total
  const fresh=buildChargeLines(i.data,a.data,p.data,freshTotal)
  const fingerprint=rows=>JSON.stringify((rows||[]).map(l=>[l.id,l.folioId,cents(l.amount),cents(l.paid),cents(l.remaining),l.currency]).sort((x,y)=>x[0].localeCompare(y[0])))
  if(["cancelada","cancelado"].includes(normalize(r.data.estado))||String(r.data.moneda||"ARS").toUpperCase()!==currency||Boolean(r.data.no_show)!==wasNoShow||cents(freshTotal)!==cents(total)||cents(paidTotal(p.data))!==cents(paid)||!accountChargeBalance(fresh,freshTotal,p.data).consistent||fingerprint(fresh)!==fingerprint(lines))throw new Error("La cuenta cambió o necesita revisión. Cerrá y volvé a abrir el cobro antes de registrar el pago.")
}

// A contextual collection must stay in the selected open folio and reconcile
// its charge projection with the actual folio-level ledger balance.
export function scopedPaymentLines(lines,folioId){
 return folioId?lines.filter(line=>idOf(line.folioId)===idOf(folioId)):lines
}
export function verifyFolioPaymentScope(lines,items,folioAllocations,folio,currency){
 if(!folio||folio.status!=="open"||folio.currency!==currency)throw new Error("El folio seleccionado ya no está abierto o cambió de moneda.")
 const scoped=scopedPaymentLines(lines,folio.id),charges=items.filter(item=>item.status==="active"&&idOf(item.folio_id)===idOf(folio.id)).reduce((sum,item)=>sum+cents(item.total),0),credits=folioAllocations.filter(row=>idOf(row.folio_id)===idOf(folio.id)).reduce((sum,row)=>sum+cents(row.amount),0)
 if(scoped.some(line=>line.currency!==currency)||folioAllocations.some(row=>idOf(row.folio_id)===idOf(folio.id)&&row.currency!==currency)||Math.max(0,charges-credits)!==scoped.reduce((sum,line)=>sum+nonnegative(line.remaining),0))throw new Error("El saldo del folio requiere conciliación. Revisá sus cargos y pagos antes de cobrar.")
 return scoped
}
export async function readFolioPaymentScope(client,propertyId,reservationId,folioId,lines,items,currency){
 const [f,a]=await Promise.all([client.from("hotel_folios").select("id,label,status,currency").eq("property_id",propertyId).eq("reservation_id",Number(reservationId)).eq("id",folioId).maybeSingle(),client.from("hotel_folio_payment_allocations").select("folio_id,amount,currency").eq("property_id",propertyId).eq("reservation_id",Number(reservationId)).eq("folio_id",folioId)])
 if(f.error||a.error)throw f.error||a.error
 return{folio:f.data,lines:verifyFolioPaymentScope(lines,items,a.data||[],f.data,currency)}
}
