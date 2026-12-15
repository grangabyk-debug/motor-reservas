// Reservation amounts stored as net use the reservation's historical tax snapshot.
export const historicalVat=item=>item?.impuestos_desglosados?Math.max(0,Number(item.iva_porcentaje)||0):0
export const roundCommercial=value=>Math.round((Number(value)||0)*100)/100
export const finalFromBookedNet=(value,item)=>roundCommercial((Number(value)||0)*(1+historicalVat(item)/100))
export const netFromFinal=(value,item)=>Math.round(((Number(value)||0)/(1+historicalVat(item)/100))*1e6)/1e6
export const operationalMoney=(value,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",minimumFractionDigits:0,maximumFractionDigits:2}).format(roundCommercial(value))
export function roomMoveDecision({reservation,targetRoom,sourceRoom,start,end,targetRate,rateIssue=""}){
 const available=targetRate!==null&&targetRate!==undefined&&Number.isFinite(Number(targetRate))&&Number(targetRate)>=0
 return{reservationId:reservation.id,roomId:Number(targetRoom.id),start,end,sourceRoom,targetRoom,currentRate:Number(reservation.tarifa_noche)||0,targetRate:available?Number(targetRate):null,rateIssue:available?"":rateIssue||"No hay una tarifa válida de calendario para el destino.",dateChanged:start!==reservation.fecha_entrada||end!==reservation.fecha_salida,netRates:true,vatRate:historicalVat(reservation),currency:reservation.moneda||"ARS"}
}
