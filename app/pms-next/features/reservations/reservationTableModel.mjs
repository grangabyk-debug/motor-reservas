import{reservationAmounts}from"../../../pms-shared/core/paymentStatus.mjs"
export{reservationAmounts}
export const listColumns=[
 ["number","Reserva"],["guest","Huésped"],["booked","Fecha de reserva"],["room","Habitación"],["category","Categoría"],["arrival","Check-in"],["departure","Check-out"],["nights","Noches"],["total","Importe total"],["status","Estado"],["source","Origen"],["payment","Estado de pago"],["balance","Saldo"],["meal","Régimen"],["email","Email"],["phone","Teléfono"],["tags","Etiquetas"]
]
export const defaultColumns=["number","guest","booked","room","arrival","departure","nights","total","status","source","payment","tags"]
export const defaultEnabled=["booked","arrival","departure","stay","status","category","source"]
export const filterLabels={booked:"Fecha de reserva",arrival:"Check-in",departure:"Check-out",stay:"Estadía",status:"Estado",category:"Categoría",source:"Origen",meal:"Régimen",payment:"Estado de pago",tags:"Etiquetas"}
export const dateFilters=["booked","arrival","departure","stay"]
export const reservationState=r=>r.no_show?"noshow":r.estado
export const sourceValue=r=>r.canal_reserva||"Directa"
export const categoryValues=r=>[...new Set((r.rooms||[]).map(room=>room.tipo).filter(Boolean))]
export const mealValue=r=>r.regimen||"Sin especificar"
export const stateOptions=[["confirmada","Confirmada"],["pendiente","Pendiente"],["tentativa","Tentativa"],["alojado","En hotel"],["finalizada","Finalizada"],["cancelada","Cancelada"],["noshow","No Show"]]
export const paymentOptions=[["paid","Pagado"],["pending","Parcial"],["due","Pendiente"],["free","Sin cargo"],["credit","Saldo a favor"]]
export const paymentLabel=value=>paymentOptions.find(([key])=>key===value)?.[1]||"—"

export const paymentState=(item,paid)=>reservationAmounts(item,paid).payment
// A cancelled booking retains the nightly rate for history, not as a new charge.
export function cancellationLines(item){
 if(item.estado!=="cancelada"||!item.cancellation_penalty_status)return null
 if(item.cancellation_penalty_status!=="charged")return []
 return [{
  key:"cancellation",title:"Penalidad de cancelación",
  amount:Number(item.precio_sin_impuestos_nacionales??item.precio_total)||0,finalAmount:Number(item.precio_total)||0
 }]
}
export function assignmentLabel(item){
 const rooms=(item.rooms||[]).map(x=>x.nombre)
 if(!item.no_show&&!["cancelada","finalizada","fusionada"].includes(item.estado)&&item.planning_pending_rooms?.length){
   rooms.push(item.planning_pending_rooms.length===1?"Por asignar":item.planning_pending_rooms.length+" por asignar")
 }
 return rooms.join(", ")
}
export function filterOptions(items,key){
 if(key==="status")return stateOptions
 if(key==="payment")return paymentOptions
 if(key==="tags")return [...new Map(items.flatMap(r=>(r.tags||[]).map(t=>[t.id,t.label+(t.active?"":" (archivada)")]))).entries()].sort((a,b)=>a[1].localeCompare(b[1],"es"))
 const values=items.flatMap(r=>key==="category"?categoryValues(r):[key==="source"?sourceValue(r):mealValue(r)])
 return [...new Set(values)].sort((a,b)=>String(a).localeCompare(String(b),"es")).map(v=>[v,v])
}
export const hasCriterion=(key,v)=>dateFilters.includes(key)?!!(v?.from||v?.to):Array.isArray(v)&&v.length>0
export const datePart=v=>String(v||"").slice(0,10)
export function matchesListFilters(r,enabled,values){
 return enabled.every(key=>{
 const v=values[key];if(!hasCriterion(key,v))return true
 if(dateFilters.includes(key)){
  const from=v.from||"",to=v.to||""
  if(key==="stay"){const a=datePart(r.fecha_entrada),b=datePart(r.fecha_salida);return !!a&&!!b&&(!from||b>from)&&(!to||a<=to)}
  const d=datePart(key==="booked"?r.created_at:key==="arrival"?r.fecha_entrada:r.fecha_salida)
  return !!d&&(!from||d>=from)&&(!to||d<=to)
 }
 const field=key==="status"?[reservationState(r)]:key==="category"?categoryValues(r):key==="source"?[sourceValue(r)]:key==="meal"?[mealValue(r)]:key==="tags"?(r.tags||[]).map(t=>t.id):[r.payment]
 return field.some(x=>v.includes(x))
 })
}
export function columnValue(r,key){
 switch(key){
 case "number":return r.numero_reserva||String(r.id)
 case "guest":return r.nombre_huesped||""
 case "booked":return datePart(r.created_at)
 case "room":return assignmentLabel(r)
 case "category":return categoryValues(r).join(", ")
 case "arrival":return r.fecha_entrada
 case "departure":return r.fecha_salida
 case "nights":return Number(r.noches??0)
 case "total":return reservationAmounts(r).total
 case "balance":return reservationAmounts(r).balance
 case "status":return reservationState(r)
 case "source":return sourceValue(r)
 case "payment":return r.payment
 case "meal":return mealValue(r)
 case "email":return r.email_huesped
 case "phone":return r.telefono_huesped
 case "tags":return (r.tags||[]).map(t=>t.label).sort((a,b)=>a.localeCompare(b,"es")).join(", ")
 default:return ""
 }
}
export function sortListRows(rows,key,direction){
 if(!key)return rows
 const sign=direction==="asc"?1:-1
 return [...rows].sort((a,b)=>{
  const x=columnValue(a,key),y=columnValue(b,key)
  if(["total","balance"].includes(key)&&a.moneda!==b.moneda)return String(a.moneda||"").localeCompare(String(b.moneda||""))
  const c=typeof x==="number"&&typeof y==="number"?x-y:String(x??"").localeCompare(String(y??""),"es",{numeric:true,sensitivity:"base"})
  return c*sign||Number(b.id)-Number(a.id)
 })
}
export function cleanColumns(values){
 const known=new Set(listColumns.map(x=>x[0]))
 const columns=[...new Set((Array.isArray(values)?values:defaultColumns).filter(x=>known.has(x)))]
 for(const key of ["number","guest"])if(!columns.includes(key))columns.unshift(key)
 return columns
}
