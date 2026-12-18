import {calendarIndex,resolveNight,rateKey,ratePatch,dateWindow} from "./rateMatrixModel.mjs"
import {roomType} from "./rateCalendarUtils.mjs"

export const rowLabels={
 price:"Tarifa base",min_stay:"Estadía mínima",max_stay:"Estadía máxima",
 stop_sell:"Venta cerrada",closed_to_arrival:"Cerrado para llegadas",closed_to_departure:"Cerrado para salidas"
}
export const flags=["stop_sell","closed_to_arrival","closed_to_departure"]
export function firstAllowed(today){
 const date=new Date(today.slice(0,7)+"-01T12:00:00Z")
 date.setUTCMonth(date.getUTCMonth()-1)
 return date.toISOString().slice(0,10)
}
export function parseCell(field,raw){
 if(flags.includes(field)&&typeof raw==="boolean")return raw
 const v=String(raw??"").trim().replace(",",".")
 if(field==="price"){
  if(!/^\d+(\.\d{1,2})?$/.test(v)||Number(v)<=0||!Number.isFinite(Number(v)))throw Error("Ingresá un precio positivo con hasta dos decimales, sin separador de miles.")
 }else if(!["min_stay","max_stay"].includes(field)||!/^\d+$/.test(v)||Number(v)<(field==="min_stay"?1:0)||Number(v)>365){
  throw Error(field==="max_stay"?"La máxima admite de 1 a 365 noches o 0 para quitarla.":"Ingresá de 1 a 365 noches.")
 }
 return Number(v)
}
export function fieldValue(night,field,final){
 if(field==="price")return night.price===null?null:Number(final(night.price))
 if(flags.includes(field))return Boolean(night.row?.[field])
 return Number(night.row?.[field]??(field==="min_stay"?1:0))
}
export function updateGrid(changes,units,day,field,raw,index,final,today){
 if(!dateWindow(day,1).length||day<today||!units.length)throw Error("Revisá la fecha y las habitaciones seleccionadas.")
 const value=parseCell(field,raw), next={...changes}
 for(const room of units){
  const key=rateKey(room.id,day), values={...next[key]?.values},night=resolveNight(room,day,index)
  if(fieldValue(night,field,final)===value)delete values[field]
  else values[field]=value
  if(Object.keys(values).length)next[key]={id:room.id,day,category:roomType(room),values}
  else delete next[key]
 }
 if(Object.keys(next).length>10000)throw Error("El límite es de 10.000 celdas por operación.")
 return next
}
export function applyFields(row,values,toNet){
 const result={...row}
 for(const [key,value] of Object.entries(values)){
  const v=parseCell(key,value)
  result[key]=key==="price"?toNet(v):key==="max_stay"&&!v?null:v
 }
 if(result.max_stay!=null&&result.min_stay>result.max_stay)throw Error("La mínima supera la máxima el "+row.stay_date+". Revisá las restricciones.")
 return result
}
export function gridPayload(changes,rooms,index,toNet,today){
 const byId=new Map(rooms.filter(x=>x.activa!==false).map(r=>[String(r.id),r]))
 return Object.values(changes).map(({id,day,category,values})=>{
  const room=byId.get(String(id))
  if(!room||roomType(room)!==category||!dateWindow(day,1).length||day<today)throw Error("Cambió la fecha o la habitación. Actualizá la matriz.")
  const {row}=resolveNight(room,day,index)
  const base=ratePatch({room,day,index,mode:row?.stop_sell?"close":"open"})
  return applyFields({...base,season_name:row?.season_name??null},values,toNet)
 })
}
export function validateSnapshot(changes,rooms,index,settings,snapshot){
 if(JSON.stringify(settings)!==JSON.stringify(snapshot.settings))throw Error("Cambió la configuración comercial. Volvé a cargar la matriz.")
 const fresh=calendarIndex(snapshot.rooms,snapshot.rates)
 for(const {id,day,category} of Object.values(changes)){
  const before=resolveNight({id,tipo:category},day,index),after=resolveNight({id,tipo:category},day,fresh)
  if(JSON.stringify(before)!==JSON.stringify(after))throw Error("Alguien modificó la tarifa del "+day+". Descartá el borrador y actualizá la matriz.")
 }
 const cats=new Set(Object.values(changes).map(x=>x.category))
 const scope=list=>list.filter(r=>r.activa!==false&&cats.has(roomType(r))).map(r=>JSON.stringify([r.id,roomType(r)])).sort().join()
 if(scope(rooms)!==scope(snapshot.rooms))throw Error("Cambió el inventario. Descartá el borrador y actualizá la matriz.")
 return fresh
}
export function planDates(plan,days,closed,today){
 if(!days.length||days.some(d=>!dateWindow(d,1).length||d<today||d<plan.valid_from||d>plan.valid_to))throw Error("Elegí fechas dentro de la vigencia del plan a partir de hoy.")
 const dates=new Set(plan.closed_dates||[])
 for(const d of days)closed?dates.add(d):dates.delete(d)
 return [...dates].sort()
}

export function copyFromCategory(room,day,source,index,rooms,category){
 const group=category?rooms.filter(r=>r.activa!==false&&roomType(r)===category):[room]
 if(!group.length)throw Error("La categoría de origen ya no está disponible.")
 const variants=group.map(r=>{
  const {price,row}=resolveNight(r,source,index)
  if(price==null)throw Error("Hay fechas de origen sin tarifa válida.")
  return {price,min_stay:row?.min_stay??1,max_stay:row?.max_stay??null,stop_sell:row?.stop_sell??false,closed_to_arrival:row?.closed_to_arrival??false,closed_to_departure:row?.closed_to_departure??false}
 })
 if(variants.some(v=>JSON.stringify(v)!==JSON.stringify(variants[0])))throw Error("La categoría de origen tiene precios o restricciones diferentes el "+source+". Elegí otra categoría o copiá cada unidad por separado.")
 return {...ratePatch({room,day,index,mode:"open"}),...variants[0]}
}
export function combinedRows(draft,rows){
 if(!["weekly","price","percent","amount","derive"].includes(draft.mode))return rows
 const values=Object.fromEntries(Object.entries(draft.conditions||{}).filter(([,v])=>v!==""&&v!=null).map(([k,v])=>[k,flags.includes(k)?v==="true":v]))
 return Object.keys(values).length?rows.map(row=>applyFields(row,values)):rows
}
