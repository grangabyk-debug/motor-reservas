const INVALID=new Set(["anulado","cancelado","void","rechazado","cancelled"])
export const normalize=value=>String(value||"").trim().toLowerCase()
export const validPayment=row=>!INVALID.has(normalize(row?.estado))
export const netPayment=row=>validPayment(row)?Math.max(0,Number(row?.monto||0)-Number(row?.refunded_amount||0)):0
export const paidTotal=rows=>(rows||[]).reduce((sum,row)=>sum+netPayment(row),0)
export function paidByReservation(rows=[]){
  const map=new Map()
  for(const row of rows){if(!validPayment(row))continue;const id=Number(row.reserva_id);map.set(id,(map.get(id)||0)+netPayment(row))}
  return map
}
