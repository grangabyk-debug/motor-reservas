import{boardLabel}from"../rates/boardBasis.mjs"
export const BUILT_INS=[["preconfirmation","Pre-confirmación de reserva"],["confirmation","Confirmación de reserva"],["cancellation","Cancelación de reserva"],["availability","Disponibilidad"],["budget","Presupuesto"],["payment","Confirmación de pago"],["invoice","Envío de factura"]]
export function buildTemplate(key,context){
  const{hotel,guest,reservation,arrival,departure,rooms,pax,total}=context
  const details=`Reserva: **${reservation}**\nEntrada: ${arrival}\nSalida: ${departure}\nHabitación: ${rooms}\nPasajeros: ${pax}${context.stayTerms||""}\nTotal de la reserva: ${total}`
  const shortDetails=`Reserva: **${reservation}**\nEntrada: ${arrival}\nSalida: ${departure}\nHabitación: ${rooms}`
  if(key==="preconfirmation")return{subject:`${hotel} · Pre-confirmación de reserva ${reservation}`,text:`Hola ${guest},\n\nRecibimos tu solicitud de reserva en ${hotel}. Te compartimos los datos registrados para que puedas revisarlos:\n\n${details}\n\nLa reserva queda pendiente de confirmación final. Si necesitás corregir algún dato, respondé este correo.\n\nSaludos,\n${hotel}`}
  if(key==="cancellation")return{subject:`${hotel} · Cancelación de reserva ${reservation}`,text:`Hola ${guest},\n\nTe informamos que tu reserva en ${hotel} fue cancelada.\n\n${shortDetails}\n\nSi necesitás volver a reservar o tenés alguna consulta, respondé este correo.\n\nSaludos,\n${hotel}`}
  if(key==="availability")return{subject:`${hotel} · Disponibilidad para tu estadía`,text:`Hola ${guest},\n\nTe compartimos la disponibilidad registrada para las fechas consultadas en ${hotel}:\n\n${shortDetails}\nPasajeros: ${pax}\n\nPodemos ajustar esta propuesta antes de confirmar la reserva.\n\nSaludos,\n${hotel}`}
  if(key==="budget")return{subject:`${hotel} · Presupuesto de estadía`,text:`Hola ${guest},\n\nTe enviamos el presupuesto para tu estadía en ${hotel}:\n\n${details}\n\nSaludos,\n${hotel}`}
  if(key==="payment")return{subject:`${hotel} · Confirmación de pago · Reserva ${reservation}`,text:`Hola ${guest},\n\nConfirmamos la recepción del pago asociado a tu reserva en ${hotel}.\n\nResumen de la reserva:\n${details}\n\nSaludos,\n${hotel}`}
  if(key==="invoice")return{subject:`${hotel} · Envío de factura · Reserva ${reservation}`,text:`Hola ${guest},\n\nTe enviamos adjunta la factura correspondiente a tu estadía en ${hotel}.\n\n${shortDetails}\n\nSaludos,\n${hotel}`}
  return{subject:`${hotel} · Confirmación de reserva ${reservation}`,text:`Hola ${guest},\n\nTu reserva en ${hotel} está confirmada.\n\n${details}\n\nSi necesitás hacer algún cambio o agregar una solicitud, respondé este correo.\n\nSaludos,\n${hotel}`}
}


export function defaultMessage(status){
 return status==="cancelada"?"cancellation":["pendiente","tentativa"].includes(status)?"preconfirmation":"confirmation"
}
export function stayTerms(item){
 const details=Array.isArray(item?.habitaciones_detalle)?item.habitaciones_detalle:[]
 const rows=details.flatMap((r,i)=>{
  const plan=String(r.rate_plan_name||r.direct_rate_plan_snapshot?.public_name||"").replace(/[\r\n<>*]/g," ").trim()
  if(!plan)return []
  const base=Number(r.tarifa_base_noche),net=Number(r.tarifa_noche)
  const discount=!r.occupancy_fee&&base>0&&net>=0&&net<base?Math.round((1-net/base)*10000)/100:0
  const services=(r.direct_rate_plan_snapshot?.package_items||[]).map(x=>String(x.name).replace(/[<>*\r\n]/g," ")).join(", ")
  return ["Tarifa"+(details.length>1?" de habitación "+(i+1):"")+": "+plan+boardLabel(r.direct_rate_plan_snapshot?.board_basis)+(services?" · Incluye "+services:"")+(discount?" · "+discount.toLocaleString("es-AR")+" % de descuento":"")]
 })
 const infants=details.reduce((sum,r)=>sum+Number(r.shared_children||0),0)
 if(infants)rows.push("Menores sin cargo que comparten cama: "+infants)
 return rows.length?"\n"+rows.join("\n"):""
}
