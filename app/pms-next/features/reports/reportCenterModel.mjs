import {buildPerformance,dayCount,shiftDay,validRange} from "./reportPerformance.mjs"

export const normalize=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()
const n=v=>Number.isFinite(Number(v))?Number(v):0
const round=v=>Math.round((v+Number.EPSILON)*100)/100
export const localDay=(value,tz="America/Argentina/Buenos_Aires")=>{
 if(!value)return ""
 try{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(value));return ["year","month","day"].map(k=>parts.find(p=>p.type===k)?.value).join("-")}catch{return ""}
}
export const roomIds=r=>[...new Set([r.habitacion_id,...(Array.isArray(r.habitaciones_ids)?r.habitaciones_ids:[])].filter(Boolean).map(String))]
const isCancelled=r=>["cancelada","cancelled","canceled","anulada","anulado"].includes(normalize(r.estado))
const isNoShow=r=>r.no_show||["no_show","no show"].includes(normalize(r.estado))
const validStay=r=>!isCancelled(r)&&!isNoShow(r)&&!r.merged_into_id&&!["fusionada","presupuesto","cotizacion","borrador","tentativa_expirada"].includes(normalize(r.estado))
const between=(v,a,b)=>!!v&&v>=a&&v<=b
export function yearComparison(from,to,year){
 const y=Number(year),base=Number(from?.slice(0,4))
 if(!validRange(from,to)||!Number.isInteger(y)||y<1900||y>2200)return null
 function shift(value){const d=Number(value.slice(8)),m=Number(value.slice(5,7)),target=Number(value.slice(0,4))+y-base,last=new Date(Date.UTC(target,m,0)).getUTCDate();return String(target)+"-"+String(m).padStart(2,"0")+"-"+String(Math.min(d,last)).padStart(2,"0")}
 const a=shift(from),b=shift(to);return validRange(a,b)?{from:a,to:b}:null
}
export function comparisonRows(main,prior,interval="day"){
 const make=days=>{
  const map=new Map(),startYear=Number(days[0]?.date?.slice(0,4))
  for(let i=0;i<days.length;i++){
   const d=days[i],offset=String(Number(d.date.slice(0,4))-startYear),k=interval==="month"?offset+"-"+d.date.slice(5,7):interval==="week"?String(Math.floor(i/7)).padStart(3,"0"):offset+"-"+d.date.slice(5)
   const row=map.get(k)||{key:k,start:d.date,end:d.date,sold:0,available:0,revenue:0,currencyNights:0}
   row.sold+=d.sold;row.available+=d.available;row.revenue+=d.revenue;row.currencyNights+=d.currencyNights;row.end=d.date;map.set(k,row)
  }
  return map
 }
 const a=make(main.days),b=make(prior.days)
 return [...new Set([...a.keys(),...b.keys()])].sort().map(key=>{
  const x=a.get(key),y=b.get(key),occ=r=>r?.available?r.sold/r.available*100:null
  return {key,date:x?.start||"—",priorDate:y?.start||"—",end:x?.end||"—",sold:x?.sold??null,priorSold:y?.sold??null,occupancy:occ(x),priorOccupancy:occ(y),revenue:x?.revenue??null,priorRevenue:y?.revenue??null,delta:occ(x)==null||occ(y)==null?null:occ(x)-occ(y)}
 })
}
export function managerRows(data,day,currency,tz){
 const {rooms=[],reservations=[]}=data,fromYear=day.slice(0,4)+"-01-01",fromMonth=day.slice(0,7)+"-01",tomorrow=shiftDay(day,1),nextEnd=shiftDay(day,7)
 const calc=(from,to)=>{
  const perf=buildPerformance({...data,from,to,currency}),active=reservations.filter(validStay)
  const arrivals=active.filter(r=>between(r.fecha_entrada,from,to)),departures=active.filter(r=>between(r.fecha_salida,from,to))
  const bookings=active.filter(r=>between(localDay(r.created_at,tz),from,to))
  const inHouse=active.filter(r=>normalize(r.estado)==="alojado"&&r.fecha_entrada<=to&&r.fecha_salida>to)
  return {...perf,arrivals:arrivals.length,departures:departures.length,noShows:reservations.filter(r=>isNoShow(r)&&between(localDay(r.no_show_at,tz),from,to)).length,cancellations:reservations.filter(r=>isCancelled(r)&&between(localDay(r.cancelled_at,tz),from,to)).length,bookings:bookings.length,sameDay:bookings.filter(r=>localDay(r.created_at,tz)===r.fecha_entrada).length,bookedNights:bookings.reduce((s,r)=>s+Math.max(0,dayCount(r.fecha_entrada,r.fecha_salida)-1||0)*roomIds(r).length,0),inHouse:inHouse.reduce((s,r)=>s+(r.cantidad_huespedes==null?0:n(r.cantidad_huespedes)),0),stayers:inHouse.filter(r=>r.fecha_entrada<to).length}
 }
 const a=calc(day,day),b=calc(fromMonth,day),c=calc(fromYear,day),d=calc(tomorrow,tomorrow),e=calc(tomorrow,nextEnd)
 const definitions=[["arrivals","Llegadas previstas"],["departures","Salidas previstas"],["noShows","No show registrados"],["cancellations","Cancelaciones registradas"],["bookings","Reservas creadas (vigentes)"],["sameDay","Reservas del mismo día"],["bookedNights","Noches reservadas al crear reservas vigentes"],["sold","Noches vendidas"],["available","Capacidad actual (noches)"],["occupancy","Ocupación reservada (%)"],["revenue","Alojamiento estimado ("+currency+")"],["adr","ADR estimado ("+currency+")"],["revpar","RevPAR estimado ("+currency+")"]]
 const rows=definitions.map(([key,metric])=>({metric,day:a[key]??null,month:b[key]??null,year:c[key]??null}))
 rows.push({metric:"Huéspedes alojados (estado actual)",day:a.inHouse,month:null,year:null},{metric:"Reservas que continúan (estado actual)",day:a.stayers,month:null,year:null})
 return {rows,forecast:[{metric:"Llegadas mañana",day:d.arrivals},{metric:"Salidas mañana",day:d.departures},{metric:"Ocupación mañana (%)",day:d.occupancy},{metric:"Ocupación próximos 7 días (%)",day:e.occupancy},{metric:"Alojamiento estimado próximos 7 días ("+currency+")",day:e.revenue}],capacity:rooms.length}
}
export function receptionList(reservations,rooms,from,to,mode){
 const map=new Map(rooms.map(r=>[String(r.id),r]))
 return reservations.filter(r=>mode==="cancelled"?isCancelled(r):mode==="noshow"?isNoShow(r):validStay(r)).filter(r=>mode==="arrivals"?between(r.fecha_entrada,from,to):mode==="departures"?between(r.fecha_salida,from,to):mode==="inhouse"?normalize(r.estado)==="alojado"&&r.fecha_entrada<=to&&r.fecha_salida>from:mode==="cancelled"||mode==="noshow"?between(r.fecha_entrada,from,to):false).map(r=>{
  const ids=roomIds(r),details=Array.isArray(r.habitaciones_detalle)?r.habitaciones_detalle:[],names=ids.map(id=>map.get(id)?.nombre).filter(Boolean),types=[...new Set([...ids.map(id=>map.get(id)?.tipo),...details.map(d=>d.tipo||d.room_type_name)].filter(Boolean))]
  return {id:r.id,reservation:r.numero_reserva||String(r.id),guest:r.nombre_huesped||"—",arrival:r.fecha_entrada,departure:r.fecha_salida,time:mode==="departures"?r.hora_salida_estimada:r.hora_llegada_estimada,nights:Math.max(0,dayCount(r.fecha_entrada,r.fecha_salida)-1||0),guests:r.cantidad_huespedes??null,category:types.join(", ")||"Sin categoría",room:names.join(", ")||"Sin asignar",status:mode==="noshow"?"No show":r.estado||"—",checkin:normalize(r.estado)==="alojado"?"Alojado":normalize(r.estado)==="finalizada"?"Finalizada":"—",unassigned:Math.max(0,Math.max(ids.length,details.length,1)-names.length)}
 })
}
const itemGroups={lodging:"Alojamiento",parking:"Estacionamiento",product:"Productos y servicios",service:"Productos y servicios",extra:"Extras",fee:"Tasas y cargos",adjustment:"Ajustes",tax:"Impuestos",cancellation:"Cancelaciones",no_show:"No show"}
export const itemGroup=i=>itemGroups[normalize(i.source_type)]||i.source_type||"Otros cargos"
export function transactionRows(items,payments,reservations,rooms,tz){
 const rs=new Map(reservations.map(r=>[String(r.id),r])),rm=new Map(rooms.map(r=>[String(r.id),r]))
 const common=(row,resId,roomId)=>{const r=rs.get(String(resId));return {reservationId:resId,reservation:r?.numero_reserva||resId||"—",guest:r?.nombre_huesped||"—",room:rm.get(String(roomId||r?.habitacion_id))?.nombre||"—",reservationStatus:r?.estado||"—",user:row.created_by||"Sistema / sin registro",recorded:row.created_at||"",date:localDay(row.created_at,tz)}}
 return [...items.map(i=>({...common(i,i.reservation_id,i.room_id),id:"charge:"+i.id,kind:"Cargo",category:itemGroup(i),description:i.description||i.source_type,service:i.service_date||"",currency:i.currency,status:i.status,charge:i.status==="active"?n(i.total):null,payment:null,refund:null,net:i.status==="active"?round(n(i.total)-n(i.tax)):null,tax:i.status==="active"?n(i.tax):null})),...payments.map(p=>({...common(p,p.reserva_id),id:"pay:"+p.id,kind:"Pago",category:p.metodo||"Sin medio",description:p.referencia||p.metodo||"Pago",service:null,currency:p.moneda,status:p.estado,charge:null,payment:n(p.monto),refund:n(p.refunded_amount),net:null,tax:null}))]
}
export function dailyCharges(items,day){
 const start=day.slice(0,4)+"-01-01",month=day.slice(0,7)+"-01",m=new Map()
 function add(label,currency,date,amount){
  if(!between(date,start,day)||!currency)return
  const k=currency+"|"+label,r=m.get(k)||{metric:label,currency,day:0,month:0,year:0};r.year+=amount;if(date>=month)r.month+=amount;if(date===day)r.day+=amount;m.set(k,r)
 }
 for(const i of items){if(i.status!=="active")continue;add(itemGroup(i),i.currency,i.service_date,round(n(i.total)-n(i.tax)));add("Impuestos registrados",i.currency,i.service_date,n(i.tax))}
 return [...m.values()].map(r=>({...r,day:round(r.day),month:round(r.month),year:round(r.year)})).sort((a,b)=>a.currency.localeCompare(b.currency)||a.metric.localeCompare(b.metric))
}
export function cashReportRows(sessions,tz){
 return sessions.flatMap(s=>["ARS","USD"].filter(c=>c==="ARS"||[s.opening_amount_usd,s.closing_amount_usd,s.expected_amount_usd].some(v=>v!=null&&n(v)!==0)).map(currency=>{
  const suffix=currency==="USD"?"_usd":"",opening=s["opening_amount"+suffix],expected=s["expected_amount"+suffix],closing=s["closing_amount"+suffix]
  return {id:s.id+currency,session:s.id,drawer:s.drawer_name||"Caja",opened:s.opened_at,closed:s.closed_at,day:localDay(s.opened_at,tz),user:s.opened_by||"—",closedBy:s.closed_by||"—",status:s.status,currency,opening:opening==null?null:n(opening),expected:s.status==="closed"&&expected!=null?n(expected):null,closing:s.status==="closed"&&closing!=null?n(closing):null,difference:s.status==="closed"&&closing!=null&&expected!=null?round(n(closing)-n(expected)):null,note:s.notes||""}
 }))
}
export function accountBalances(folios,items,allocations,reservations){
 const rs=new Map(reservations.map(r=>[String(r.id),r])),map=new Map(folios.map(f=>[String(f.id),{...f,charges:0,allocated:0,conflict:false}]))
 for(const i of items){if(i.status!=="active")continue;const f=map.get(String(i.folio_id));if(!f)continue;if(i.currency!==f.currency)f.conflict=true;else f.charges+=n(i.total)}
 for(const a of allocations){const f=map.get(String(a.folio_id));if(!f)continue;if(a.currency!==f.currency)f.conflict=true;else f.allocated+=n(a.amount)}
 return [...map.values()].map(f=>{const r=rs.get(String(f.reservation_id));return {id:f.id,reservationId:f.reservation_id,reservation:r?.numero_reserva||String(f.reservation_id),guest:r?.nombre_huesped||"—",arrival:r?.fecha_entrada,departure:r?.fecha_salida,status:r?.estado||"—",folio:f.label,payer:f.payer_name||"—",currency:f.currency,charges:round(f.charges),allocated:round(f.allocated),balance:f.conflict?null:round(f.charges-f.allocated),conflict:f.conflict}}).filter(r=>r.conflict||r.balance!==0)
}
