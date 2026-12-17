export const hours=Array.from({length:24},(_,i)=>String(i).padStart(2,"0"))
export function hourLabel(hour,format){
 const n=Number(hour.slice(0,2)),minutes=hour.slice(3)||"00"
 return format==="12"?(n%12||12)+":"+minutes+(n<12?" a. m.":" p. m."):hour.slice(0,2)+":"+minutes
}
export function displayRate(room,nights,mode){
 const total=Number(room.total)
 if(mode==="lowest"&&Number(room.lowest_price)>0)return [Number(room.lowest_price),"Noche más económica"]
 if(mode==="average"&&nights>0)return [Math.round(total*100/nights)/100,"Promedio por noche"]
 return [total,"Total de la estadía"]
}
export function byRate(offers){
 const rates=new Map()
 for(const offer of offers){
  if(!offer.unit_id){rates.set(offer.key||offer.type,offer);continue}
  const key=offer.rate_plan_id||"base"
  const prev=rates.get(key)
  const units=[...(prev?.units||[]),offer]
  const best=prev&&prev.total<=offer.total?prev:offer
  rates.set(key,{...best,units,available_count:units.length})
 }
 return [...rates.values()]
}
export function guestIssues(form,settings,validate){
 const errors=validate(form)
 if(!form.phone?.trim()&&settings.phoneRequired===false)delete errors.phone
 if(!/\p{L}/u.test(form.firstName||""))errors.firstName="Ingresá tu nombre."
 if(!/\p{L}/u.test(form.lastName||""))errors.lastName="Ingresá tu apellido."
 if(errors.name&&!errors.firstName&&!errors.lastName)errors.lastName=errors.name
 return errors
}
