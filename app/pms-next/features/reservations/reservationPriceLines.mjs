import { chainParts } from "../planning/starterStay.mjs"
import { commercialChargeAmount } from "./commercialChargeAmount.mjs"

export const fmtDate=value=>value?new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short",year:"numeric"}).format(new Date(`${String(value).slice(0,10)}T12:00:00`)).replace(".",""):"—"
export const money=(value,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:2}).format(Number(value)||0)

// A cancelled booking retains the nightly rate for history, not as a new charge.
export function cancellationLines(item){
 if(item.estado!=="cancelada"||!item.cancellation_penalty_status)return null
 if(item.cancellation_penalty_status!=="charged")return []
 return [{
  key:"cancellation",title:"Penalidad de cancelación",
  amount:Number(item.precio_sin_impuestos_nacionales??item.precio_total)||0,finalAmount:Number(item.precio_total)||0
 }]
}

export function serviceLines(item,room,rooms=[]){
  const cancellation=cancellationLines(item)
  if(cancellation)return cancellation
  const lines=[],assigned=rooms.length?rooms:[room].filter(Boolean)
  const nights=Math.max(1,Number(item.noches)||Math.round((new Date(`${item.fecha_salida}T12:00:00`)-new Date(`${item.fecha_entrada}T12:00:00`))/86400000)||1)
  const stayAmount=Number(item.tarifa_noche||0)*nights||Number(item.subtotal||item.precio_sin_impuestos_nacionales||item.precio_total||0)
  if(assigned.length>1)lines.push({key:"stay",title:chainParts(item).length?"Alojamiento por tramos":`Alojamiento grupal · ${assigned.length} habitaciones`,meta:`${item.regimen||"Alojamiento"} · ${nights} noche${nights===1?"":"s"}`,detail:`${assigned.map(item=>item.nombre).join(", ")} · ${fmtDate(item.fecha_entrada)} al ${fmtDate(item.fecha_salida)}`,amount:stayAmount})
  else lines.push({key:"stay",title:`${room?.tipo||"Habitación"} ${room?.nombre||""}`.trim(),meta:`${item.regimen||"Alojamiento"} · ${nights} noche${nights===1?"":"s"}`,detail:`Estadía del ${fmtDate(item.fecha_entrada)} al ${fmtDate(item.fecha_salida)}`,amount:stayAmount})
  const services=Array.isArray(item.servicios)?item.servicios.filter(row=>!item.no_show||!row?.no_show_penalty):[]
  services.forEach((service,index)=>{const qty=Number(service?.cantidad||service?.qty||1)||1,unit=Number(service?.precio||service?.price||service?.importe||0),total=Number(service?.total||service?.precio_total||unit*qty),chargedNights=Number(service?.noches||0),metaParts=[];if(qty>1)metaParts.push(`${qty} unidades`);if(chargedNights>0)metaParts.push(`${chargedNights} noche${chargedNights===1?"":"s"}`);lines.push({key:`service-${service?.id||index}`,title:service?.nombre||service?.name||service?.descripcion||"Servicio",meta:metaParts.join(" · ")||"Servicio",detail:service?.detalle||service?.detail||"",amount:total,finalAmount:service?.total_final})})
  if(Number(item.cochera_total)>0)lines.push({key:"parking",title:"Cochera",meta:"Adicional de estadía",detail:"",amount:Number(item.cochera_total)})
  if(Number(item.mascotas_total)>0)lines.push({key:"pets",title:"Mascotas",meta:"Adicional de estadía",detail:"",amount:Number(item.mascotas_total)})
  if(Number(item.early_checkin_importe)>0)lines.push({key:"early",title:"Early check-in",meta:"Servicio adicional",detail:"",amount:Number(item.early_checkin_importe)})
  if(Number(item.late_checkout_importe)>0)lines.push({key:"late",title:"Late check-out",meta:"Servicio adicional",detail:"",amount:Number(item.late_checkout_importe)})
  if(Number(item.extra)>0)lines.push({key:"extra",title:item.extra_descripcion||"Extra",meta:"Cargo adicional",detail:"",amount:Number(item.extra)})
  const discountAmount=Math.max(0,Number(item.descuento_importe)||0)
  if(discountAmount>0){
    const type=String(item.descuento_tipo||"").toLowerCase(),value=Math.max(0,Number(item.descuento_valor)||0),isPercent=type==="percent"||type==="porcentaje"
    const reason=String(item.descuento_motivo||"").trim()||"Motivo no documentado"
    const origin=String(item.descuento_origen||"manual").toLowerCase(),originLabel=origin==="rule"?"Regla configurada":origin==="promotion"?"Promoción configurada":origin==="package"?"Paquete":origin==="channel"?"Canal":"Ingresado manualmente"
    lines.push({key:"discount",kind:"discount",title:isPercent&&value>0?`Descuento ${value}%`:"Descuento aplicado",meta:`${originLabel} · −${money(commercialChargeAmount({amount:discountAmount},item),item.moneda)}`,detail:reason,amount:-discountAmount})
  }
  return lines
}
