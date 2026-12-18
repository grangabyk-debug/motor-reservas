import {useRef} from "react"
import {supabase} from "../../../../lib/supabase"
import {notifyPms} from "../../core/pmsFeedback.mjs"
import {netPriceFromCommercial,commercialPriceFromNet} from "../../core/priceTax"
import {readRateSnapshot,writeCalendar} from "./rateWorkspaceData"
import {updateGrid,validateSnapshot,gridPayload,planDates} from "./matrixEdits.mjs"

export default function useMatrixChanges({propertyId,today,canEdit,ready,rooms,index,propertySettings,taxes,draft,setDraft,review,setReview,setError,saving,setSaving,savingRef,load}){
 const batching=draft?.mode==="grid",plan=draft?.mode==="plan"?draft.plan:null
 const changes=batching?draft.changes:{}
 const final=n=>commercialPriceFromNet(n,taxes), toNet=n=>netPriceFromCommercial(n,taxes)
 const revision=useRef(0)
 function reset(){revision.current++;setDraft(null);setReview(null);setError("")}
 function stage(cells,day,field,value){
  if(!canEdit||!ready||saving||review||draft&&!batching)throw Error("Terminá la edición actual.")
  const next=updateGrid(changes,cells.map(c=>c.room),day,field,value,index,final,today)
  setError("")
  const rows=Object.values(next)
  setDraft(rows.length?{propertyId,mode:"grid",changes:next,ids:[...new Set(rows.map(x=>String(x.id)))],from:rows.map(x=>x.day).sort()[0],to:rows.map(x=>x.day).sort().at(-1),weekdays:[0,1,2,3,4,5,6]}:null)
 }
 function openPlan(p,from,to=from){
  if(!canEdit||!ready||draft||saving||p.property_id!==propertyId)return
  setError("");setReview(null)
  setDraft({propertyId,mode:"plan",plan:p,closed:!(from===to&&p.closed_dates.includes(from)),ids:[],weekdays:[0,1,2,3,4,5,6],from,to})
 }
 async function run(days){
  if(!canEdit||!ready||saving||savingRef.current||draft?.propertyId!==propertyId||(!batching&&!plan))return
  const token=++revision.current
  savingRef.current=true;setSaving(review?"apply":"preview");setError("")
  try{
   if(plan){
    const closed_dates=planDates(plan,days,draft.closed,today)
    const delta=days.filter(day=>plan.closed_dates.includes(day)!==draft.closed)
    if(!delta.length)throw Error("El plan ya tiene ese estado para las fechas elegidas.")
    if(!review){setReview({delta,closed_dates});return}
    if(JSON.stringify(closed_dates)!==JSON.stringify(review.closed_dates))throw Error("Revisá las fechas nuevamente.")
    // Scope and previous values are part of the UPDATE to reject a concurrent plan edit.
    let update=supabase.from("hotel_direct_rate_plans").update({closed_dates})
     .eq("property_id",propertyId).eq("id",plan.id).eq("active",true)
     .eq("name",plan.name).eq("valid_from",plan.valid_from).eq("valid_to",plan.valid_to)
     .eq("closed_dates","{"+plan.closed_dates.join(",")+"}")
    update=plan.room_type==null?update.is("room_type",null):update.eq("room_type",plan.room_type)
    const {data,error}=await update.select("id").maybeSingle()
    if(error||!data)throw Error("No se guardó el cierre. Actualizá el plan y revisá tus permisos.")
   }else{
    const snapshot=await readRateSnapshot(propertyId,draft.from,draft.to)
    if(token!==revision.current)return
    const fresh=validateSnapshot(changes,rooms,index,propertySettings,snapshot)
    const payload=gridPayload(changes,snapshot.rooms,fresh,toNet,today)
    if(!review){setReview({payload});return}
    if(JSON.stringify(payload)!==JSON.stringify(review.payload))throw Error("Cambió el borrador. Volvé a revisar.")
    await writeCalendar(propertyId,payload)
   }
   if(token!==revision.current)return
   reset();notifyPms(plan?"Disponibilidad del plan actualizada.":"Cambios de la matriz guardados.")
   await load()
   window.dispatchEvent(new CustomEvent("hl:rates-updated",{detail:{propertyId}}))
  }catch(e){if(token===revision.current){setReview(null);setError(e.message||"No se pudo completar la operación.")}}
  finally{savingRef.current=false;setSaving("")}
 }
 return {changes,stage,final,warn:setError,openPlan,plan,reset,run,back:()=>{setReview(null);setError("")},batching,review}
}
