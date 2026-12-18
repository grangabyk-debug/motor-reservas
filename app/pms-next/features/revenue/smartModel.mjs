import {officialSpecialEvents, reviewNights, argentinaToday} from "../rates/specialDatesModel.mjs"
import {shiftDay} from "../rates/commercialCalendar.mjs"

export const move=shiftDay
export function calendar(today=argentinaToday()){
  return Object.fromEntries(officialSpecialEvents(today).flatMap(event=>
    reviewNights(event,today).map(day=>[day,event.name])))
}
export const stamp=(day,options={weekday:"short",day:"numeric",month:"short"})=>
  new Intl.DateTimeFormat("es-AR",{...options,timeZone:"UTC"}).format(new Date(day+"T12:00:00Z")).replaceAll(".","")
export const cash=(value,currency="ARS")=>value==null?"—":Number(value).toLocaleString("es-AR",{
  style:"currency", currency,minimumFractionDigits:0,maximumFractionDigits:2
})
export const sign=n=>n>0?"+":""
export const open=r=>!r.blocked&&!r.decision&&r.target>0&&r.current>0&&r.target!==r.current
export const status=r=>r.decision==="apply"?"Aplicada":r.decision==="dismiss"?"Rechazada":
  ({closed:"Venta cerrada",full:"Sin cupo",missing:"Falta tarifa",mixed:"Tarifas distintas",outside:"Fuera de límites"})[r.blocked]||
  (open(r)?"Pendiente":r.limited?"En el límite":r.rule?"Alerta":"Sin cambios")
export const reason=r=>r.reason==="manual"?"Precio manual":r.rule||({
  high:"Ocupación alta",late:"Baja demanda cercana",rising:"Ritmo en alza",event:r.event||r.holiday||"Fecha especial",
  pace:"Reservas en aumento",weekend:"Fin de semana protegido",hold:"Sin señal de ajuste"
})[r.reason]
export const pct=(num,den)=>den?Math.round(1000*num/den)/10:0
export function aggregate(rows){
  const sum=k=>rows.reduce((n,r)=>n+Number(r[k]||0),0)
  const capacity=sum("capacity"),sold=sum("sold")
  return {capacity,sold,occupancy:pct(sold,capacity),left:sum("left"),pickup:sum("pickup"),previous:sum("previous"),
    suggestions:rows.filter(open).length,arrivals:sum("arrivals"),departures:sum("departures")}
}
export function simulate(rows,percent=100){
  const share=Math.max(0,Math.min(100,Number(percent)))/100
  const eligible=rows.filter(open)
  const amount=k=>Math.round(eligible.reduce((n,r)=>n+Math.round(100*r[k])*r.left,0)*share)
  const before=amount("current"), after=amount("target")
  return {before:before/100,after:after/100,change:(after-before)/100,left:aggregate(eligible).left}
}
export function selection(rows){
  return rows.map(({day,type,rev,manual})=>({day,type,rev,...(manual!=null?{manual}:{})}))
}
export function linkedPrices(rows,base,amount,diffs,bounds){
  const result=[]
  if(!Number.isFinite(amount)||amount<=0)throw Error("Ingresá un precio válido.")
  for(const row of rows.filter(r=>r.day===base.day)){
    if(row.type!==base.type&&!Object.hasOwn(diffs,row.type))continue
    const delta=row.type===base.type?0:Number(diffs[row.type])
    const manual=Math.round((amount+delta)*100)/100,limit=Object.hasOwn(bounds,row.type)?bounds[row.type]:null
    if(row.blocked||row.decision||!row.current||!Number.isFinite(manual)||manual<(limit?.min??0.01)||manual>(limit?.max??999999999999))
      throw Error("Revisá el precio y los límites de "+row.type+".")
    if(manual!==row.current)result.push({...row,manual,target:manual,reason:"manual",limited:false})
  }
  if(!result.length)throw Error("No hay diferencias para aplicar.")
  return result
}
export function cleanRules(cfg,types){
  const keep=t=>types.includes(t)
  return {...cfg,
    bounds:Object.fromEntries(Object.entries(cfg.bounds).filter(([t,b])=>keep(t)&&(b.min!==""||b.max!=="")).map(([t,b])=>[t,{min:Number(b.min),max:Number(b.max)}])),
    custom:cfg.custom.map(c=>{if(c.types.some(t=>!keep(t)))throw Error("Revisá las categorías de "+c.name+".");return c}),
    quotes:cfg.quotes.filter(q=>keep(q.type))}
}
export const newRule=()=>({name:"",enabled:true,scope:"each",types:[],threshold:75,test:"gte",change:10,earliest:0,latest:364,round:0,from:null,to:null})
