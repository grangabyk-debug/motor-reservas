import {resolveNight,ratePatch} from "./rateMatrixModel.mjs"
export function ruleFor(rules,category,day){
 return rules.find(x=>x.category===category&&x.enabled!==false&&(!x.valid_from||day>=x.valid_from)&&(!x.valid_to||day<=x.valid_to))
}
export function packageCost(p,seats){
 return (p.package_items||[]).reduce((sum,x)=>sum+Number(x.amount)*(x.charge_mode==="per_person_night"?seats:1),0)
}
export function nightPrice(base,p,rule,adults,children){
 if(base==null)return null
 const count=adults+children
 const charges=Number(p?.extra_guest_net)>0?Math.max(0,count-p.included_guests)*p.extra_guest_net:rule?Math.max(0,adults-rule.adults_included)*rule.adult_net+Math.max(0,children-rule.children_included)*rule.child_net:0
 const value=Number(p?.value||0),protectedPart=p?.protect_meals&&value<0?packageCost(p,count):0
 const price=p?.price_mode==="fixed"?value:p?.price_mode==="delta"?base+value:Number(base)+(base-protectedPart)*value/100
 return price>0?price+charges:null
}
export function intervalRows(draft,options,all,rows){
 if(draft.mode==="derive"){
  const source=all.find(x=>String(x.id)===draft.sourceId)
  const percent=Number(draft.value)
  if(!source||!Number.isFinite(percent)||draft.value===""||percent<=-100||percent>500)throw Error("Elegí una habitación de referencia y un diferencial entre −99 y 500 %.")
  if(options.rooms.some(x=>x.id===source.id))throw Error("Quitá la habitación de referencia de los destinos.")
  rows=options.rooms.flatMap(room=>options.days.map(day=>{
   const price=resolveNight(source,day,options.index).price
   if(price==null)throw Error("Falta precio de referencia para "+day)
   return ratePatch({room,day,index:options.index,mode:"price",value:options.percentage(options.toFinal(price),percent),toNet:options.toNet,toFinal:options.toFinal,percentage:options.percentage})
  }))
 }
 if(!draft.season?.trim())return rows
 return rows.map(x=>({...x,season_name:draft.season.trim()}))
}
