import {buildPerformance,shiftDay,dayCount,previousPeriod,validRange} from "../reports/reportPerformance.mjs"

export {shiftDay,dayCount,validRange}
export const measures={revenue:"Ingresos",occupancy:"Ocupación",sold:"Noches",adr:"ADR",revpar:"RevPAR",net:"Neto estimado"}
export const dimensions={length:"Duración de la estadía",lead:"Anticipación",segment:"Segmento",category:"Tipo de habitación",weekday:"Día de la semana",channel:"Canal de reserva"}
export const periods={"30":"Próximos 30 días","60":"Próximos 60 días","90":"Próximos 90 días","365":"Próximos 365 días",last:"Últimos 30 días",month:"Este mes",previous:"Mes anterior",year:"Este año",custom:"Personalizado"}
export const comparisons={prior:"Período anterior",year:"Año anterior por fecha",weekday:"Año anterior por día",none:"Sin comparar"}
const dow=["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"]
const lengths=["1","2","3","4–6","7–13","14+"]
const leads=["0","1","2","3–6","7–13","14–30","31–60","61+","Sin dato"]
const norm=x=>String(x??"").trim().toLowerCase()
const dec=new Intl.NumberFormat("es-AR",{maximumFractionDigits:1})
const amount=new Intl.NumberFormat("es-AR",{maximumFractionDigits:2})
const axis=new Intl.NumberFormat("es-AR",{maximumFractionDigits:1,notation:"compact"})
export function format(n,k,currency,short=false){
  if(!Number.isFinite(n))return "—"
  if(k==="occupancy")return dec.format(n)+" %"
  if(short)return axis.format(n)
  if(k==="sold")return dec.format(n)
  return (currency==="USD"?"US$ ":"$ ")+amount.format(n)
}
export function dateText(day,full=false){
  if(!day)return ""
  return new Date(day+"T12:00:00Z").toLocaleDateString("es-AR",{day:"numeric",month:"short",...(full?{year:"numeric"}:{}),timeZone:"UTC"}).replaceAll(".","")
}
export function dayInZone(value,zone){
  if(!value||!Number.isFinite(Date.parse(value)))return null
  try{return new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value))}
  catch{return new Date(value).toISOString().slice(0,10)}
}
export function rangeFor(preset,today){
  const start=today.slice(0,7)+"-01"
  if(preset==="last")return {from:shiftDay(today,-29),to:today}
  if(preset==="month")return {from:start,to:shiftDay(shiftDay(start,32).slice(0,7)+"-01",-1)}
  if(preset==="year")return {from:today.slice(0,4)+"-01-01",to:today.slice(0,4)+"-12-31"}
  if(preset==="previous"){const to=shiftDay(start,-1);return {from:to.slice(0,7)+"-01",to}}
  return {from:today,to:shiftDay(today,(Number(preset)||30)-1)}
}
const yearBack=d=>{
  const first=String(Number(d.slice(0,4))-1)+d.slice(4,8)+"01"
  const day=shiftDay(first,Number(d.slice(8))-1)
  return day.slice(0,7)===first.slice(0,7)?day:shiftDay(day,-1)
}
export function comparisonRange({from,to},mode){
  if(mode==="none")return null
  if(mode==="weekday")return {from:shiftDay(from,-364),to:shiftDay(to,-364)}
  if(mode==="year")return {from:yearBack(from),to:yearBack(to)}
  return previousPeriod(from,to)
}
export function delta(now,prior,metric){
  if(!Number.isFinite(now)||!Number.isFinite(prior)||(metric!=="occupancy"&&!prior))return null
  const change=metric==="occupancy"?now-prior:100*(now-prior)/Math.abs(prior)
  return {value:change,text:(change>0?"+":"")+dec.format(change)+(metric==="occupancy"?" pp":" %")}
}
export function snapshotPair(now,past){
  if(!now||!past||now.stay_date!==past.stay_date||now.currency!==past.currency)return null
  const valid=r=>r.occupancy_on_books!=null&&Number.isFinite(Number(r.occupancy_on_books))&&Number(r.sellable_rooms)>0
  if(!valid(now)||!valid(past))return null
  return {day:now.stay_date,now:Number(now.occupancy_on_books),past:Number(past.occupancy_on_books)}
}
const empty=label=>({label,revenue:0,fees:0,sold:0,priced:0,costed:0,capacity:0,byType:new Map()})
function add(g,v){
  g.sold++
  const x=g.byType.get(v.type)||{revenue:0,sold:0}
  x.sold++
  if(v.value!==null){
    g.priced++
    g.revenue+=v.value
    x.revenue+=v.value
    if(v.fee!==null){g.fees+=v.fee;g.costed++}
  }
  g.byType.set(v.type,x)
}
function finish(g){
  const {revenue,sold,capacity,priced,costed,fees}=g
  const income=sold&&!priced?null:revenue
  return {...g,revenue:income,occupancy:capacity?sold/capacity*100:null,adr:priced?revenue/priced:null,
    revpar:capacity&&income!=null?income/capacity:null,net:costed===priced&&priced>0?revenue-fees:null}
}
function blockedNights(blocks,rooms,from,to){
  const ids=new Set(rooms.map(r=>String(r.id))),result=new Map()
  for(const b of blocks){
    const id=String(b.habitacion_id)
    if(!ids.has(id)||!b.fecha_desde||!b.fecha_hasta)continue
    for(let d=b.fecha_desde>from?b.fecha_desde:from;d<b.fecha_hasta&&d<=to;d=shiftDay(d,1)){
      if(!result.has(d))result.set(d,new Set())
      result.get(d).add(id)
    }
  }
  return result
}
const periodKey=(day,start,grain)=>grain==="month"?day.slice(0,7):grain==="week"?Math.floor((dayCount(start,day)-1)/7):day
const get=(map,k)=>{if(!map.has(k))map.set(k,empty(k));return map.get(k)}
const bucket=(n,maxes,labels)=>labels[maxes.filter(x=>n>x).length]
export function analyze(data,{from,to,currency,baseCurrency,grain="day",alignTo,comparison,type="",source="",state="",zone,now=Date.now()}){
  if(!validRange(from,to))throw Error("El período debe tener entre 1 y 366 días.")
  const rooms=data.rooms.filter(r=>r.activa!==false&&!["mantenimiento","fuera_servicio","fuera de servicio","fuera_de_servicio","out_of_service"].includes(norm(r.estado)))
  const selected=rooms.filter(r=>!type||(r.tipo||"Sin categoría")===type)
  const costs=new Map(data.channelCosts.filter(c=>c.active!==false&&c.currency===currency).map(c=>[norm(c.channel_name),c]))
  const reservations=data.reservations.filter(r=>!r.merged_into_id&&(!source||(r.canal_reserva||"Sin origen")===source)&&
    (!state||r.estado===state)&&!(r.estado==="tentativa"&&(r.tentative_expired_at||Date.parse(r.tentative_expires_at)<=now)))
  const total=empty("Total"),timeline=new Map(),splits=Object.fromEntries(Object.keys(dimensions).map(k=>[k,new Map()]))
  const closed=blockedNights(data.blocks,selected,from,to),meta=new Map()
  // Mantener la misma ventana de comparación al cambiar la granularidad.
  // Un mes de 30 noches puede compararse con partes de dos meses anteriores.
  const alignedDay=day=>{
    if(!alignTo)return day
    if(comparison!=="year")return shiftDay(alignTo.from,dayCount(from,day)-1)
    const next=String(Number(day.slice(0,4))+1)+day.slice(4)
    return next<alignTo.from?alignTo.from:next
  }
  const keyFor=day=>periodKey(alignedDay(day),alignTo?.from||from,grain)
  const report=buildPerformance({rooms,reservations,from,to,currency,baseCurrency,roomType:type,onNight:n=>{
    const {reservation:r,room,date,channel}=n
    let info=meta.get(r)
    if(!info){
      const nights=Math.max(1,dayCount(r.fecha_entrada,r.fecha_salida)-1)
      const created=dayInZone(r.created_at,zone),lead=created?dayCount(created,r.fecha_entrada)-1:null
      const cost=costs.get(norm(r.canal_reserva||"Directa"))
      const volume=n.segments.reduce((s,x)=>s+Math.max(0,dayCount(x.start,x.end)-1),0)
      info={length:bucket(nights,[1,2,3,6,13],lengths),
        lead:lead===null||lead<0?"Sin dato":bucket(lead,[0,1,2,6,13,30,60],leads),
        segment:r.group_id?"Grupos":r.partner_id?"Convenios":"Particulares",
        cost,fixed:Number(cost?.fixed_fee_per_reservation||0)/Math.max(1,volume)}
      meta.set(r,info)
    }
    const category=room.tipo||"Sin categoría",value=n.currency===currency?n.value:null
    const v={type:category,value,fee:info.cost&&value!==null?value*Number(info.cost.commission_percent||0)/100+info.fixed:null}
    closed.get(date)?.delete(String(room.id))
    const labels={...info,weekday:dow[(new Date(date+"T12:00:00Z").getUTCDay()+6)%7],channel,category}
    add(total,v);add(get(timeline,keyFor(date)),v)
    for(const key of Object.keys(splits))add(get(splits[key],labels[key]),v)
  }})
  const series=[]
  for(let day=from;day<=to;day=shiftDay(day,1)){
    const row=get(timeline,keyFor(day)),capacity=selected.length-(closed.get(day)?.size||0)
    if(!row.start){row.start=day;row.bucket=keyFor(day);series.push(row)}
    row.end=day;row.capacity+=capacity;total.capacity+=capacity
  }
  for(const g of series)g.label=grain==="month"?new Date(g.start+"T12:00:00Z").toLocaleDateString("es-AR",{month:"short",year:"2-digit",timeZone:"UTC"}):dateText(g.start)
  return {total:finish(total),aligned:!!alignTo,series:series.map(finish),splits,range:{from,to},warnings:{missing:report.unassigned,conflicts:report.conflicts,other:report.otherNights,zero:report.estimatedRates}}
}
export function chartRows(current,prior,dimension){
  const before=prior?.total.sold?prior:null
  if(!dimension){
    const lookup=before?.aligned?new Map(before.series.map(row=>[row.bucket,row])):null
    return current.series.map((g,i)=>({...g,prior:(lookup?lookup.get(g.bucket):before?.series[i])||null}))
  }
  const a=current.splits[dimension],b=before?.splits[dimension]||new Map()
  const ordered={weekday:dow,length:lengths,lead:leads}[dimension]
  const keys=ordered||[...new Set([...a.keys(),...b.keys()])].sort((x,y)=>(a.get(y)?.revenue||0)-(a.get(x)?.revenue||0)||x.localeCompare(y))
  return keys.map(k=>({...finish(a.get(k)||empty(k)),prior:before?finish(b.get(k)||empty(k)):null}))
}
export function exportTable(rows,metric,currency){
  const field=v=>'"'+(typeof v==="number"?v.toFixed(2).replace(".",","):String(v??"").replace(/^[\s]*[=+@-]/,m=>"'"+m)).replaceAll('"','""')+'"'
  const data=[["Grupo","Desde","Hasta","Indicador","Moneda","Actual","Comparación desde","Comparación hasta","Comparación"],...rows.map(x=>[x.label,x.start,x.end,measures[metric],["sold","occupancy"].includes(metric)?"":currency,x[metric],x.prior?.start,x.prior?.end,x.prior?.[metric]])]
  return "\ufeff"+data.map(row=>row.map(field).join(";")).join("\r\n")
}
