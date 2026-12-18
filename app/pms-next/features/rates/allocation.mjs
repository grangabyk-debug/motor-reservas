import {resolveNight,ratePatch} from "./rateMatrixModel.mjs"
import {roomType} from "./rateCalendarUtils.mjs"

// Physical units are the sellable entities. Keep current openings first and
// never spill an allocation to another category, property or hidden unit.
export function allocate(rooms,days,index,input){
 const reset=input==="all"
 if(!reset&&!/^\d+$/.test(String(input)))throw Error("Ingresá una cantidad entera de habitaciones.")
 const groups=new Map()
 for(const room of rooms){
  const type=roomType(room)
  if(!groups.has(type))groups.set(type,[])
  groups.get(type).push(room)
 }
 const rows=[]
 for(const [category,units] of groups){
  const goal=reset?units.length:Number(input)
  if(goal>units.length)throw Error(category+" tiene "+units.length+" unidades seleccionadas. Revisá la cantidad para venta.")
  for(const day of days){
   const nights=units.map(room=>({room,...resolveNight(room,day,index)}))
   nights.sort((a,b)=>Number(!!a.row?.stop_sell)-Number(!!b.row?.stop_sell)||Number(a.price==null)-Number(b.price==null)||String(a.room.id).localeCompare(String(b.room.id),"es",{numeric:true}))
   nights.forEach(({room,row},i)=>{
    const close=i>=goal
    if(close!==!!row?.stop_sell)rows.push(ratePatch({room,day,index,mode:close?"close":"open"}))
   })
  }
 }
 return rows
}
