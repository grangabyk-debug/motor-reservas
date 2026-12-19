export const actions={limit:"Fijar cupo por noche",inherit:"Volver al cupo habitual",close:"Cerrar venta",open:"Reabrir venta",percent:"Cambiar porcentaje del plan"}
export const shortDate=d=>d?String(d).slice(0,10).split("-").reverse().join("/"):"—"
export const quotaAt=(plan,day)=>plan.quota_calendar?.[day]??plan.daily_quota??null
const week=["Do","Lu","Ma","Mi","Ju","Vi","Sá"]
export const weekdayChoices=[1,2,3,4,5,6,0].map(i=>[i,week[i]])
const stamp=d=>Date.parse(d+"T12:00:00Z")
const key=t=>new Date(t).toISOString().slice(0,10)
export function batchNights(intervals,weekdays,today){
 if(!intervals?.length||intervals.length>8||!weekdays.length)throw Error("Elegí al menos un período y un día de la semana.")
 const days=new Set()
 for(const {start,end} of intervals){
  const a=stamp(start),b=stamp(end)
  if(!Number.isFinite(a+b)||key(a)!==start||key(b)!==end||a>b||start<today||b-a>365*86400000)throw Error("Usá períodos de hasta 366 noches, desde hoy, con la última noche incluida.")
  for(let t=a;t<=b;t+=86400000)if(weekdays.includes(new Date(t).getUTCDay()))days.add(key(t))
 }
 if(!days.size||days.size>366)throw Error("La selección debe abarcar entre 1 y 366 noches distintas.")
 return [...days].sort()
}
export const cap=n=>n==null?"Sin tope propio":n===0?"Sin cupo":n===1?"1 habitación":n+" habitaciones"
export function previewBatch({plans,operation,value,intervals,weekdays,today}){
 if(!Object.hasOwn(actions,operation)||!plans.length||plans.length>50)throw Error("Seleccioná entre 1 y 50 planes.")
 const percent=operation==="percent",nights=percent?[]:batchNights(intervals,weekdays,today)
 const amount=percent||operation==="limit"?Number(value):null
 if(amount!=null&&(!String(value).trim()||!Number.isFinite(amount)))throw Error("Ingresá un valor.")
 if(percent&&(amount<=-100||amount>500||Number(amount.toFixed(2))!==amount))throw Error("Ingresá un porcentaje mayor a −100 y hasta 500, con dos decimales como máximo.")
 if(operation==="limit"&&(!Number.isInteger(amount)||amount<0||amount>10000))throw Error("El cupo debe ser un entero de 0 a 10.000.")
 const items=[]
 for(const p of plans){
  if(!p.desk_version||p.valid_to<today||(nights.length&&(nights[0]<p.valid_from||nights.at(-1)>p.valid_to)))throw Error("Revisá la vigencia de «"+p.name+"». Todas las fechas deben estar dentro del período del plan.")
  const lines=[]
  if(percent){
   if(p.price_mode!=="percent")throw Error("«"+p.name+"» no es un plan porcentual.")
   if(Number(p.value)!==amount)lines.push({date:"Vigencia del plan",before:p.value+" %",after:amount+" %"})
  }else{
   const closed=new Set(p.closed_dates||[])
   for(const day of nights){
    const was=closed.has(day),own=p.quota_calendar?.[day],quota=quotaAt(p,day)
    if(operation==="limit"||operation==="inherit"){
     if(operation==="inherit"?own==null:own===amount)continue
     const next=operation==="inherit"?p.daily_quota:amount
     lines.push({date:shortDate(day),before:cap(quota)+(own==null?" · habitual":""),after:cap(next)+(operation==="inherit"?" · habitual":" · especial")+(was?" · venta cerrada":"")})
    }else if(was!==(operation==="close")){
     lines.push({date:shortDate(day),before:was?"Cerrado":"Abierto",after:was?"Abierto · "+cap(quota):"Cerrado"})
    }
   }
  }
  if(lines.length)items.push({plan:p,lines})
 }
 if(!items.length)throw Error("Los planes ya tienen estos valores.")
 return {operation,amount,nights,items,targets:items.map(({plan})=>({id:plan.id,version:plan.desk_version}))}
}
export function changeDetails(changes){
 const result=[],price=([mode,n,c])=>mode==="percent"?n+" %":(mode==="fixed"?"Fijo":"Ajuste")+" neto "+c+" "+n
 if(changes.price)result.push("Precio · "+changes.price.map(price).join(" → "))
 if(changes.regular)result.push("Cupo habitual · "+changes.regular.map(cap).join(" → "))
 for(const day of Object.keys(changes.quota||{}).sort())result.push(shortDate(day)+" · "+changes.quota[day].map(x=>x==null?"Habitual":cap(x)).join(" → "))
 for(const d of changes.opened||[])result.push(shortDate(d)+" · Venta reabierta")
 for(const d of changes.closed||[])result.push(shortDate(d)+" · Venta cerrada")
 return result
}

export function calendarSummary(dates,quotas){
 const spans=[]
 for(const day of [...dates].sort()){
  const last=spans.at(-1),limit=quotas?.[day]
  if(last&&limit===last.limit&&stamp(day)-stamp(last.end)===86400000)last.end=day
  else spans.push({day,end:day,limit})
 }
 return spans.map(({day,end,limit})=>shortDate(day)+(day===end?"":" al "+shortDate(end))+(quotas?" · "+cap(limit):"")).join(" / ")
}
