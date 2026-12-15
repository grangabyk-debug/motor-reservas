const numeric=value=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value))
export const moneyRound=value=>Math.sign(Number(value)||0)*Math.round((Math.abs(Number(value)||0)+Number.EPSILON)*100)/100
// UI only: net values remain the source for the fiscal reconciliation.
// Prefer the immutable gross service snapshot where available.
export function commercialChargeAmount(line,reservation){
 const net=Number(line.amount)||0
 if(numeric(line.finalAmount))return moneyRound(Number(line.finalAmount))
 const rate=reservation?.impuestos_desglosados?Math.max(0,Number(reservation.iva_porcentaje)||0):0
 return moneyRound(net*(1+rate/100))
}
