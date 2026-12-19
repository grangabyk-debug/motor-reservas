import {boards} from "../rates/boardBasis.mjs"

const clean = str => String(str??"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()
const count = n => Number.isSafeInteger(Number(n)) && Number(n)>0 ? Number(n) : 0
const labels = new Map(Object.entries(boards).map(([key,value])=>[clean(value),key]))
const alias = {ro:"room",ep:"room",sa:"room","sin desayuno":"room","sin comidas":"room","solo habitacion":"room",bb:"breakfast","b b":"breakfast","con desayuno":"breakfast",desayuno:"breakfast","alojamiento con desayuno":"breakfast","alojamiento y desayuno":"breakfast",ad:"breakfast",hb:"half",mp:"half",pc:"full",fb:"full",ai:"inclusive","all inclusive":"inclusive"}
function board(value){
 const key=clean(value)
 return Object.hasOwn(boards,key)?key:labels.get(key)??(Object.hasOwn(alias,key)?alias[key]:"unspecified")
}
// Only count products identified as a meal, never a note mentioning breakfast.
function isBreakfast(value){
 return /^(desayunos?|breakfast)( (extra|adicional|continental|americano|buffet|infantil|adulto|nino|individual|por persona|completo|hotel|sin gluten|celiaco|para llevar|premium|estandar|simple|incluido))*$/.test(clean(value))
}
export function breakfastExtras(items,day){
 const sums=new Map(),seen=new Set()
 for(const item of items){
  const svc=item.metadata?.source_payload||{}
  if(item.status!=="active"||!item.source_key?.startsWith("service:")||!isBreakfast(item.description))continue
  const key=item.reservation_id+"/"+item.source_key
  if(seen.has(key))continue
  const scheduled=item.metadata?.scheduled_service_date
  const nightly=["per_night","per_person_night"].includes(svc.modo_cobro)
  if(scheduled?scheduled!==day:nightly&&svc.desde&&svc.hasta?!(svc.desde<day&&svc.hasta>=day):item.service_date!==day)continue
  seen.add(key)
  const id=String(item.reservation_id)
  sums.set(id,(sums.get(id)||0)+count(item.quantity))
 }
 return sums
}
function includedFor(detail,row,pax){
 const plan=detail.direct_rate_plan_snapshot||{}
 const reg=[plan.board_basis,detail.regimen,row.package_snapshot?.board_basis,row.regimen].map(board).find(x=>x!=="unspecified")
 const meals=Array.isArray(plan.package_items)?plan.package_items.filter(i=>isBreakfast(i.name)):[]
 // Package components break down the rate. Never add them twice.
 if(reg&&reg!=="room")return {included:pax,label:boards[reg],review:0}
 if(meals.length){
  const units=meals.some(i=>i.charge_mode==="per_person_night")?pax:1
  return {included:units,label:"Desayuno en paquete",review:0}
 }
 return {included:0,label:reg?boards[reg]:"Régimen a revisar",review:reg?0:pax}
}
export function breakfastPlan(row,day,extra=0){
 const state=clean(row.estado)
 if(row.no_show||row.merged_into_id||!["confirmada","alojado","finalizada"].includes(state)||row.fecha_entrada>day||row.fecha_salida<day)return null
 const details=Array.isArray(row.habitaciones_detalle)?row.habitaciones_detalle:[]
 const overnight=row.fecha_entrada<day
 const active=overnight?details.filter(d=>{
  const end=row.room_checkout_dates?.[d.habitacion_id]||d.fecha_salida||row.fecha_salida
  return (d.fecha_entrada||row.fecha_entrada)<day&&end>=day&&(!d.fecha_salida||d.fecha_salida>=day)
 }):[]
 if(!active.length&&(!overnight||details.length)&&!extra)return null
 const total=count(row.cantidad_huespedes)
 const portions=active.length?active:details.length||!overnight?[]:[{}]
 const ids=[],labels=new Set()
 let included=0,review=0,persons=0
 for(const d of portions){
  const pax=count(d.huespedes)||(details.length<=1?total:0)
  const part=includedFor(d,row,pax)
  if(d.habitacion_id)ids.push(d.habitacion_id)
  persons+=pax
  included+=part.included
  review+=part.review
  labels.add(part.label)
 }
 if(portions.length&&(!total||persons>total||!persons||(!details.length&&Object.keys(row.room_checkout_dates||{}).length))){
  included=0;review=total||1;labels.clear();labels.add("Revisar ocupación")
 }else if(portions.length&&persons<total&&portions.length===details.length){
  review+=total-persons
 }
 if(!included&&!review&&!extra)return null
 return {included,extra,review,pax:included+extra,ids,regime:[...labels].join(" / ")||"Solo extra",situation:row.fecha_salida===day?"Sale hoy":row.fecha_entrada===day?"Llega hoy":"Continúa"}
}
export const breakfastCount=(rows,key)=>rows.reduce((sum,row)=>sum+row[key],0)
export const breakfastTotals=[["pax","Desayunos"],["included","Incluidos"],["extra","Extras"],["review","Por revisar"]].map(([key,label])=>({key,label,value:rows=>breakfastCount(rows,key)}))
