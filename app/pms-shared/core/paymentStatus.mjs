const INVALID=new Set(["anulado","anulada","cancelado","cancelada","void","rechazado","rechazada","rejected","cancelled"])
export const normalize=value=>String(value||"").trim().toLowerCase()
export const validPayment=row=>!INVALID.has(normalize(row?.estado))
export const netPayment=row=>validPayment(row)?Math.max(0,Number(row?.monto||0)-Number(row?.refunded_amount||0)):0
export const paidTotal=rows=>(rows||[]).reduce((sum,row)=>sum+netPayment(row),0)
export function paidByReservation(rows=[]){
  const map=new Map()
  for(const row of rows){if(!validPayment(row))continue;const id=Number(row.reserva_id);map.set(id,(map.get(id)||0)+netPayment(row))}
  return map
}

export function checkoutBalance(item){
  const total=Math.max(0,Number(item?.precio_total)||0),paid=Math.max(0,Number(item?.paid)||0)
  const balance=Math.max(0,Math.round((total-paid)*100)/100)
  return {total,paid,balance,hasBalance:balance>.01}
}

// No Show preserves the original contract. A cancellation already stores the
// remaining obligation in precio_total. Neither replaces the actual folio ledger.
export function reservationAmounts(item={},paid=item.paid){
 const cents=value=>Math.round((Number(value)||0)*100)
 const charge=item.no_show?(item.no_show_penalty_status==="charged"?Math.max(0,cents(item.no_show_penalty_amount)):0):cents(item.precio_total)
 const received=cents(paid),balance=charge-received
 const inactive=item.no_show||item.estado==="cancelada"
 const payment=balance<0&&inactive?"credit":charge===0&&inactive&&received===0?"free":balance<=0?"paid":received>0?"pending":"due"
 return {total:charge/100,balance:balance/100,payment}
}
