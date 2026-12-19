import {datePlus,rangeNights} from "./publicBookingCalendar.mjs"

const planId=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const promo=/^[A-Z0-9_-]{1,40}$/
const value=x=>typeof x==="string"?x.trim():""
const short=x=>value(x).length<=120&&!/[\u0000-\u001f\u007f<>]/.test(value(x))?value(x):""
const count=x=>/^([1-9]|1[0-9]|20)$/.test(value(x))?Number(x):0
export function calendarDate(x){
 if(!/^20\d\d-\d\d-\d\d$/.test(value(x)))return null
 const date=new Date(x+"T00:00:00Z")
 return Number.isFinite(+date)&&date.toISOString().slice(0,10)===x?x:null
}

const days=(x,limit,fallback)=>/^\d{1,3}$/.test(value(x))&&Number(x)<=limit?Number(x):fallback
export function suggestedStay(search,today){
 if(!search?.flex)return null
 const {from,lead,nights}=search.flex
 const earliest=datePlus(today,lead)
 const checkIn=from&&from>earliest?from:earliest
 return {checkIn,checkOut:datePlus(checkIn,nights)}
}

// Only search preferences travel in a URL. No prices, inventory or customer information.
export function readBookingLink(query={}){
 const start=calendarDate(query.check_in||query.checkIn||query.checkin)
 const end=calendarDate(query.check_out||query.checkOut||query.checkout)
 const adults=count(query.adults),kids=count(query.kids),total=count(query.guests)
 const guests=adults&&adults+kids<=20?adults+kids:total||1
 const rate=value(query.rate_plan).toLowerCase(),code=value(query.promo||query.promo_code).toUpperCase()
 return {
  checkIn:start,checkOut:end&&(!start||end>start)?end:null,guests,
  kids:kids<guests&&(!adults||adults+kids===guests)?kids:0,
  roomType:short(query.room_type),
  ...(!start&&!end&&planId.test(rate)&&query.nights?{flex:{
   nights:Math.max(1,days(query.nights,365,1)),lead:days(query.lead,730,0),from:calendarDate(query.from)
  }}:{}),
  ratePlan:query.base_rates_only==="1"||rate==="base"?"base":planId.test(rate)?rate:"",
  promoCode:promo.test(code)?code:""
 }
}

export function linkPlans(plans,types,today,room=""){
 return plans.filter(p=>p.active&&p.valid_to>=today&&planId.test(p.id)&&
  (!p.room_type||(room?[room]:types).some(t=>t.trim().toLowerCase()===p.room_type.trim().toLowerCase())))
}
export function stayLimits(engine,plan,today){
 const min=Math.max(1,engine.min_nights||1,plan?.min_nights||1)
 const max=Math.min(365,plan?.max_nights??365)
 const first=datePlus(today,Math.max(engine.min_advance_days||0,plan?.min_advance||0))
 const last=datePlus(today,Math.min(engine.max_advance_days??365,plan?.max_advance??730))
 return {
  min,max,first:plan?.valid_from>first?plan.valid_from:first,
  last:plan?.valid_to?earlier(last,datePlus(plan.valid_to,1-min)):last
 }
}
function earlier(a,b){return a<b?a:b}
export function createBookingLink({url,form,engine,plans,types,today}){
 const {room,rate,checkIn,checkOut,adults,kids}=form
 const plan=linkPlans(plans,types,today,room).find(p=>p.id===rate)
 const mode=engine.room_type_rules?.__hl_search_v1?.mode
 const code=value(plan?.promo_code||form.code).toUpperCase()
 const {min,max,first,last}=stayLimits(engine,plan,today)
 if(!url)return {error:"Guardá la configuración del motor para obtener el enlace del hotel."}
 if(room&&(!types.includes(room)||short(room)!==room))return {error:"Elegí una categoría disponible para la venta online."}
 if(rate&&rate!=="base"&&!plan)return {error:"Revisá el plan y la categoría elegidos."}
 if(code&&(!promo.test(code)||rate==="base"))return {error:"Usá hasta 40 letras, números, guiones o guiones bajos para el código."}
 if(!Number.isInteger(adults)||!Number.isInteger(kids)||adults<1||kids<0||adults+kids>20||kids&&mode!=="split")return {error:"Revisá la cantidad de huéspedes."}
 if(first>last||min>max)return {error:"No hay fechas compatibles con este plan y la configuración del motor."}
 if(checkIn||checkOut){
  if(!calendarDate(checkIn)||!calendarDate(checkOut))return {error:"Completá la entrada y la salida o dejá ambas fechas libres."}
  const nights=rangeNights(checkIn,checkOut)
  if(nights<=0)return {error:"La salida debe ser posterior a la entrada."}
  if(nights<min||nights>max)return {error:"Elegí una estadía de "+min+" a "+max+" noches."}
  if(checkIn<first||checkIn>last||plan?.valid_to&&checkOut>datePlus(plan.valid_to,1))return {error:"Las fechas quedan fuera de la vigencia o la anticipación permitida."}
  if(plan?.closed_dates?.some(d=>d>=checkIn&&d<checkOut))return {error:"El plan tiene una o más noches cerradas en esas fechas."}
 }
 let link
 try{link=new URL(url)}catch{return {error:"Revisá la dirección del motor."}}
 if(!["https:","http:"].includes(link.protocol)||!/^\/book\/[^/]+$/.test(link.pathname)||link.username||link.password)return {error:"Revisá la dirección del motor."}
 link.hash=""
 const params=new URLSearchParams({source:"link"})
 if(checkIn){params.set("check_in",checkIn);params.set("check_out",checkOut)}
 else if(plan){
  // Recalculate the first suggested stay each time the guest opens a flexible link.
  params.set("nights",min)
  const lead=Math.max(plan.min_advance||0,engine.min_advance_days||0)
  if(lead)params.set("lead",lead)
  if(plan.valid_from>today)params.set("from",plan.valid_from)
 }
 if(mode==="split"){params.set("adults",adults);if(kids)params.set("kids",kids)}
 else if(mode!=="hidden")params.set("guests",adults)
 const category=room||(plan?.room_type&&types.find(t=>t.toLowerCase()===plan.room_type.trim().toLowerCase()))
 if(category&&short(category)===category)params.set("room_type",category)
 if(rate)params.set("rate_plan",rate)
 if(code)params.set("promo",code)
 link.search=params.toString()
 const href=link.href
 return {href,search:readBookingLink(Object.fromEntries(params)),
  html:'<a href="'+href.replaceAll("&","&amp;").replaceAll('"',"&quot;")+'" target="_blank" rel="noopener noreferrer">Reservar ahora</a>'}
}
