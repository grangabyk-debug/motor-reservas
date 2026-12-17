export const codeOf=d=>String(d.directPlanCode||"").trim().toUpperCase()
export function roomRequest(d,ids){
 const rooms=ids.map(id=>{
  const a=d.roomAssignments?.[id]||{}
  return {id:String(id),guests:Number(a.guests||0),minors:Number(d.roomMinors?.[id]||0),manual:!!a.manualRate,rate:Number(a.rate||0),category:a.soldAs}
 })
 const key=JSON.stringify([d.start,d.end,d.channel,d.currency,codeOf(d),Number(d.guests),rooms])
 const ready=!!rooms.length&&rooms.every(r=>Number.isInteger(r.guests)&&r.guests>=0&&r.minors>=0&&r.minors<=r.guests)&&rooms.reduce((n,r)=>n+r.guests,0)===Number(d.guests)&&
 (d.minorCount==null||rooms.reduce((n,r)=>n+r.minors,0)===Number(d.minorCount))
 return {key,rooms,ready}
}
export function offerQuery(pid,d,rooms){
 return {pid,rooms:rooms.filter(r=>!r.manual&&r.guests>0).map(({id,guests,minors})=>({id,guests,minors})),arrival:d.start,departure:d.end,code:codeOf(d)}
}
export function fits(plan,chosen,id){
 const other=Object.entries(chosen).filter(([k,v])=>String(id)!==k&&v).map(([,v])=>v)
 return !plan||(other.filter(x=>x.id===plan.id).length<Number(plan.remaining??10000)&&!other.some(x=>x.policy_id&&plan.policy_id&&x.policy_id!==plan.policy_id))
}
export function propose(rooms,offers,old,code){
 const chosen={},review=[]
 for(const {id} of rooms){
  if(!Object.hasOwn(old,id))continue
  const saved=old[id]
  if(!saved){chosen[id]=offers[id]?.find(x=>x.application==="base")||null;continue}
  const match=offers[id]?.find(x=>x.id===saved.id&&x.policy_id===saved.policy_id)
  if(!match||!fits(match,chosen,id)){review.push(id);chosen[id]=offers[id]?.find(x=>x.application==="base")||null}
  else chosen[id]=match
 }
 for(const {id} of rooms){
  if(Object.hasOwn(chosen,id))continue
  const options=(offers[id]||[]).filter(q=>fits(q,chosen,id)).sort((a,b)=>a.net_total-b.net_total||a.id.localeCompare(b.id))
  const coded=code?options.filter(q=>q.application==="code"):[]
  const auto=options.find(q=>q.application==="automatic"&&!q.policy_id&&Number(q.net_total)<Number(q.compare_total??q.base_total))
  if(coded.length===1&&!coded[0].policy_id)chosen[id]=coded[0]
  else if(!coded.length&&auto)chosen[id]=auto
  else if(options.some(q=>q.application==="base"))chosen[id]=options.find(q=>q.application==="base")
 }
 return {chosen,review}
}
export function prices(d,ids,nights){
 const chosen=d.roomPlans||{}
 let before=0,after=0
 for(const id of ids){
  const p=chosen[id],standard=p?Number(p.base_total):Number(d.roomAssignments?.[id]?.rate||0)*nights
  before+=standard;after+=p?Number(p.net_total):standard
 }
 return {before,after,delta:after-before}
}
export function writeChoices(d,key,chosen,explicit,review=[]){
 const policy=Object.values(chosen).find(p=>p?.policy_id)?.policy_id
 const regular=d.planPolicy?d.policyBeforePlan:d.cancellationPolicyId
 return {...d,roomPlans:chosen,planKey:key,explicitPlans:explicit,planReview:review,planPolicy:policy||null,policyBeforePlan:regular||"",cancellationPolicyId:policy||regular||"",directPlan:null}
}
export async function validatePlans(client,pid,d,ids,policy){
 const selected=Object.entries(d.roomPlans||{}).filter(([,p])=>p)
 const {key,rooms,ready}=roomRequest(d,ids)
 if(d.directPlan||d.planReview?.length)throw Error("Revisá la tarifa en Habitaciones.")
 if(!selected.length)return {}
 if(!ready||d.planKey!==key||d.quoteId||(d.discountType!=="none"&&Number(d.discountValue)>0))throw Error("Revisá los planes seleccionados. No se acumulan con descuentos manuales.")
 const {data,error}=await client.rpc("hl_reception_stay_offers",offerQuery(pid,d,rooms))
 if(error)throw error
 const result={}
 for(const [id,q] of selected){
  const fresh=data?.[id]?.find(x=>x.id===q.id)
  if(!fresh||fresh.policy_id&&fresh.policy_id!==policy.id||!fits(fresh,result,id)||
    ["occupancy_fee","board_basis","net_total","base_total","nightly","snapshot","currency","policy_id","application"].some(k=>JSON.stringify(q[k])!==JSON.stringify(fresh[k])))
    throw Error("Cambió el precio, la política o el cupo. Volvé a Habitaciones y revisá la tarifa.")
  result[id]=fresh
 }
 return result
}
export function applyPrices(details,plans,d){
 for(const line of details){
  const q=plans[line.habitacion_id]
  if(q)Object.assign(line,{tarifa_noche:Number(q.average),tarifa_fuente:q.source,tarifa_manual:false,tarifa_base_noche:Number(q.base_average),rate_plan_adjustment_booked_per_night:Number(q.average)-Number(q.base_average),occupancy_checked:true,occupancy_fee:q.occupancy_fee,rate_plan_id:q.application==="base"?undefined:q.id,rate_plan_name:q.name,direct_rate_plan_snapshot:q.snapshot,direct_plan_code:codeOf(d),tarifas_por_noche:q.nightly})
  else if(Object.keys(plans).length)line.tarifa_fuente=d.roomAssignments[line.habitacion_id].manualRate?"manual":"calendar_room"
 }
}
