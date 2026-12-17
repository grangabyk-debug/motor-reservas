import {supabase} from "../../../../lib/supabase"
import {shiftDay} from "./reportPerformance.mjs"
import {localDay,yearComparison} from "./reportCenterModel.mjs"

const MAX=30000
const selection="id,numero_reserva,nombre_huesped,fecha_entrada,fecha_salida,estado,no_show,no_show_at,cancelled_at,merged_into_id,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,tipo_estadia,tarifa_noche,descuento_importe,moneda,canal_reserva,created_at,cantidad_huespedes,hora_llegada_estimada,hora_salida_estimada"
const roomSelection="id,nombre,tipo,activa,estado"
const itemSelection="id,folio_id,reservation_id,room_id,source_type,description,service_date,subtotal,tax,total,currency,status,created_at,created_by"
const paymentSelection="id,reserva_id,monto,metodo,created_at,moneda,estado,refunded_amount,referencia,created_by"
const folioSelection="id,reservation_id,label,payer_name,currency,status"
const sessionSelection="id,drawer_name,opened_by,closed_by,opened_at,closed_at,opening_amount,closing_amount,expected_amount,opening_amount_usd,closing_amount_usd,expected_amount_usd,status,notes"
const movementSelection="id,session_id,reservation_id,movement_type,method,amount,currency,concept,reference,created_by,created_at"
const query=(table,cols,propertyId)=>supabase.from(table).select(cols).eq("property_id",propertyId)
async function rows(make){
 const all=[]
 for(let i=0;;i+=500){const r=await make().order("id").range(i,i+499);if(r.error)throw r.error;all.push(...(r.data||[]));if(all.length>MAX)throw new Error("El informe supera el límite de 30.000 registros. Reducí el período o consultá una exportación específica.");if((r.data||[]).length<500)return all}
}
const utcStart=day=>shiftDay(day,-1)+"T00:00:00Z"
const utcEnd=day=>shiftDay(day,2)+"T00:00:00Z"
const dated=(q,field,from,to)=>q.gte(field,utcStart(from)).lt(field,utcEnd(to))
const inDays=(v,from,to,tz)=>{const day=localDay(v,tz);return day>=from&&day<=to}
async function rpc(name,propertyId,day){
 const r=await supabase.rpc(name,{p_property_id:propertyId,p_date:day})
 if(r.error)throw r.error
 if(!r.data||r.data.property_id!==propertyId||r.data.date!==day)throw new Error("Respuesta financiera inválida.")
 return r.data
}
async function refs(propertyId,ids){
 const result=[]
 for(let i=0;i<ids.length;i+=100){const r=await rows(()=>query("reservas",selection,propertyId).in("id",ids.slice(i,i+100)));result.push(...r)}
 return result
}
async function profiles(ids){
 const out={}
 for(let i=0;i<ids.length;i+=100){const r=await supabase.from("profiles").select("id,full_name").in("id",ids.slice(i,i+100));if(!r.error)for(const p of r.data||[])out[p.id]=p.full_name}
 return out
}
const unique=values=>[...new Set(values.filter(Boolean))]
export async function loadCenterReport({mode,propertyId,filter,timeZone,baseCurrency}){
 const {from,to,compareYear,basis}=filter,tz=timeZone||"America/Argentina/Buenos_Aires"
 const rooms=()=>rows(()=>query("habitaciones",roomSelection,propertyId))
 if(["manager","occupancy","arrivals","departures","inhouse","cancelled","noshow"].includes(mode)){
  const compare=mode==="occupancy"?yearComparison(from,to,compareYear):null
  const start=mode==="manager"?to.slice(0,4)+"-01-01":compare&&compare.from<from?compare.from:from
  const end=mode==="manager"?shiftDay(to,7):compare&&compare.to>to?compare.to:to
  // Read separately for disjoint years; don't load every intervening year.
  const stay=(a,b)=>rows(()=>query("reservas",selection,propertyId).lte("fecha_entrada",b).gte("fecha_salida",a))
  const promises=[rooms(),stay(mode==="occupancy"?from:start,mode==="occupancy"?to:end)]
  if(compare)promises.push(stay(compare.from,compare.to))
  if(mode==="manager")promises.push(...["created_at","cancelled_at","no_show_at"].map(field=>rows(()=>dated(query("reservas",selection,propertyId),field,start,to))))
  const [roomList,...lists]=await Promise.all(promises)
  return {rooms:roomList,reservations:[...new Map(lists.flat().map(r=>[String(r.id),r])).values()],baseCurrency}
 }
 // Existing authoritative financial permission check (same roles and module as the trial balance).
 const today=localDay(new Date(),tz)
 const check=await rpc("hl_daily_trial_balance",propertyId,to>today?today:to)
 if(mode==="revenue"&&basis==="business"){
  // Existing protected journal or older protected report. No synthetic zero for open days.
  let journal=null
  try{journal=await rpc("hl_night_audit_journal_state",propertyId,to)}catch(e){if(e?.code==="42501")throw e}
  const day=journal?.report?.days?.find(d=>d.date===to)
  if(journal?.status==="journal_closed"&&day?.journal?.source_frozen){
   return {closed:true,source:"Diario local protegido",ledger:[...(day.journal.source_lines||[]),...(day.journal.corrections||[]).flatMap(c=>c.lines||[])],trial:check.rows||[]}
  }
  const legacy=await rpc("hl_daily_finance_state",propertyId,to)
  if(legacy.status==="closed"&&legacy.report)return {closed:true,source:"Cierre histórico protegido (UTC)",ledger:[...(legacy.report.original_lines||[]),...(legacy.report.adjustments||[]).flatMap(c=>c.lines||[])],trial:check.rows||[]}
  return {closed:false,source:"El día no tiene un diario protegido disponible. Elegí una fecha cerrada o consultá por fecha de servicio.",ledger:[]}
 }
 if(mode==="revenue"){
  const items=await rows(()=>query("hotel_folio_items",itemSelection,propertyId).gte("service_date",to.slice(0,4)+"-01-01").lte("service_date",to).eq("status","active"))
  return {items}
 }
 if(mode==="transactions"){
  const charges=()=>basis==="service"?query("hotel_folio_items",itemSelection,propertyId).gte("service_date",from).lte("service_date",to):dated(query("hotel_folio_items",itemSelection,propertyId),"created_at",from,to)
  const [allItems,allPayments,roomList]=await Promise.all([rows(charges),basis==="service"?Promise.resolve([]):rows(()=>dated(query("pagos",paymentSelection,propertyId),"created_at",from,to)),rooms()])
  const items=basis==="service"?allItems:allItems.filter(i=>inDays(i.created_at,from,to,tz)),payments=allPayments.filter(p=>inDays(p.created_at,from,to,tz))
  const [reservations,users]=await Promise.all([refs(propertyId,unique([...items.map(i=>i.reservation_id),...payments.map(p=>p.reserva_id)])),profiles(unique([...items,...payments].map(r=>r.created_by)))])
  return {items,payments,rooms:roomList,reservations,users}
 }
 if(mode==="cash"){
  const sessions=(await rows(()=>dated(query("hotel_cash_sessions",sessionSelection,propertyId),"opened_at",from,to))).filter(s=>inDays(s.opened_at,from,to,tz))
  const users=await profiles(unique(sessions.flatMap(s=>[s.opened_by,s.closed_by])))
  return {sessions,users}
 }
 if(mode==="balances"){
  const [folios,items,allocations]=await Promise.all([rows(()=>query("hotel_folios",folioSelection,propertyId)),rows(()=>query("hotel_folio_items","id,folio_id,currency,total,status",propertyId).eq("status","active")),rows(()=>query("hotel_folio_payment_allocations","id,folio_id,currency,amount",propertyId))])
  const reservations=await refs(propertyId,unique(folios.map(f=>f.reservation_id)))
  return {folios,items,allocations,reservations}
 }
 throw new Error("Informe desconocido.")
}
export async function cashSessionDetails(propertyId,sessionId){
 return rows(()=>query("hotel_cash_movements",movementSelection,propertyId).eq("session_id",sessionId))
}
