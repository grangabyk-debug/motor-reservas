import test from "node:test"
import assert from "node:assert/strict"
import {suggestedStay,createBookingLink,linkPlans,readBookingLink,calendarDate} from "../lib/directBookingLinks.mjs"
import {prioritizedRooms} from "../app/book/[slug]/bookingOptions.mjs"
import {bookingLines} from "../app/book/[slug]/basket.mjs"
import {moduleAllowed} from "../app/pms-next/core/releaseProfile.mjs"

const id="a2345678-1234-4123-8312-1234567890ab",room="Doble & jardín"
const plan={active:true,id,room_type:room,public_name:"Descanso",promo_code:"SOL_10",min_nights:2,max_nights:6,
 valid_from:"2028-02-01",valid_to:"2028-02-29",min_advance:2,max_advance:31,closed_dates:["2028-02-15"]}
const engine={room_type_rules:{__hl_search_v1:{mode:"split"}},min_nights:1,min_advance_days:1,max_advance_days:180}
const form={adults:2,kids:1,checkIn:"2028-02-12",checkOut:"2028-02-15",room,rate:id}
const make=(fields={},args={})=>createBookingLink({url:"https://demo.invalid/book/lago",engine,form:{...form,...fields},plans:[plan],types:[room,"Triple"],today:"2028-02-01",...args})
const read=href=>readBookingLink(Object.fromEntries(new URL(href).searchParams))

test("el botón HTML y el enlace conservan la misma búsqueda sin incluir importes ni datos personales",()=>{
 const {href,html,search}=make({price:1,email:"test@example.invalid",ages:[6]})
 assert.deepEqual(read(href),{checkIn:form.checkIn,checkOut:form.checkOut,guests:3,kids:1,roomType:room,ratePlan:id,promoCode:"SOL_10"})
 assert.deepEqual(read(href),search)
 assert.ok(html.includes(href.replaceAll("&","&amp;")))
 assert.doesNotMatch(html,/price|ages|email|example|Descanso|<script/i)
 assert.equal(read(make({room:""}).href).roomType,room)
})
test("compatibilidad con buscadores y enlaces directos previos",()=>{
 for(const [start,end] of [["checkIn","checkOut"],["check_in","check_out"],["checkin","checkout"]]){
  const result=readBookingLink({[start]:form.checkIn,[end]:form.checkOut,guests:"3"})
  assert.equal(result.checkIn,form.checkIn)
  assert.equal(result.checkOut,form.checkOut)
  assert.equal(result.guests,3)
 }
 assert.equal(readBookingLink({base_rates_only:"1"}).ratePlan,"base")
 assert.equal(readBookingLink({promo_code:" promo-verano "}).promoCode,"PROMO-VERANO")
})
test("la URL no puede definir un precio, habilitar una tarifa ni inyectar parámetros anidados",()=>{
 const result=readBookingLink({promo:["A","B"],price:"0",rate_plan:"interno",guests:"999",room_type:"<b>Demo</b>",kids:"21",check_in:"2027-02-29"})
 assert.deepEqual(result,readBookingLink({}))
 assert.ok(make({room:"Doble&precio=1"}).error)
 assert.ok(make({rate:"",code:"A&B"}).error)
 for(const url of ["javascript:alert(1)","invalid","https://user@example.invalid/book/lago"])assert.ok(make({},{url}).error)
})
test("no se mezclan planes inactivos, vencidos, de otra categoría ni de otra propiedad",()=>{
 const rows=[{...plan,active:false},{...plan,valid_to:"2027-01-01"},{...plan,room_type:"Triple"},plan]
 assert.deepEqual(linkPlans(rows,[room],"2028-02-01",room),[plan])
 assert.ok(make({room:"Triple"}).error)
 assert.ok(make({},{plans:[]}).error)
 assert.ok(make({},{types:[]}).error)
})
test("vigencia por noche, última noche, año bisiesto y cierres parciales",()=>{
 assert.equal(calendarDate("2028-02-29"),"2028-02-29")
 assert.equal(calendarDate("2028-02-30"),null)
 assert.ok(make().href)
 assert.ok(make({checkIn:"2028-02-28",checkOut:"2028-03-01"}).href)
 for(const changes of [{checkOut:""},{checkOut:"2028-02-13"},{checkOut:"2028-02-16"},{checkIn:"2028-02-01",checkOut:"2028-02-04"},
 {checkIn:"2028-02-22",checkOut:"2028-03-02"},{checkIn:"2028-02-27",checkOut:"2028-03-02"},{checkIn:"2028-02-30"}]){
  assert.ok(make(changes).error)
 }
 assert.equal(make({checkIn:"",checkOut:""}).search.checkIn,null)
})
test("sin fechas se sugiere el mínimo del plan al abrir el enlace y se preservan las fechas explícitas",()=>{
 const flexible=read(make({checkIn:"",checkOut:""}).href)
 assert.deepEqual(suggestedStay(flexible,"2028-02-21"),{checkIn:"2028-02-23",checkOut:"2028-02-25"})
 assert.equal(suggestedStay(read(make().href),"2028-02-21"),null)
 const future=make({checkIn:"",checkOut:""},{plans:[{...plan,valid_from:"2028-02-12"}]})
 assert.deepEqual(suggestedStay(read(future.href),"2028-02-02"),{checkIn:"2028-02-12",checkOut:"2028-02-14"})
 const invalid=readBookingLink({rate_plan:id,nights:"-10",from:"2028-02-31",lead:"99999"})
 assert.deepEqual(suggestedStay(invalid,"2028-02-29"),{checkIn:"2028-02-29",checkOut:"2028-03-01"})
})
test("se respeta el modo del hotel y hay al menos un adulto",()=>{
 assert.ok(make({kids:19}).error)
 assert.ok(make({adults:0}).error)
 assert.ok(make({kids:1},{engine:{}}).error)
 assert.equal(make({kids:0},{engine:{}}).search.guests,2)
 const hidden=make({kids:0},{engine:{room_type_rules:{__hl_search_v1:{mode:"hidden"}}}})
 assert.doesNotMatch(hidden.href,/guests|adults|kids/)
 assert.equal(readBookingLink({adults:"1",kids:"19"}).guests,20)
})
const filter={types:[room],features:[],kids:0,ratePlan:id}
const stock=[{type:room,total:9000,key:"std"},{type:room,total:11000,rate_plan_id:id,key:"plan"},{type:"Triple",total:13000,key:"extra"}]
test("el plan destacado usa la cotización pública y permite recuperar las demás tarifas",()=>{
 const {matches,alternatives}=prioritizedRooms(engine,stock,filter,2)
 assert.deepEqual(matches[0].offers,[stock[1]])
 assert.deepEqual(alternatives.map(x=>x.name),["Triple"])
 const line=bookingLines([{...matches[0].offers[0],guests:2}],"ARS")[0]
 assert.equal(line.rate_plan_id,id)
 assert.equal(line.expected_total,11000)
 assert.equal(prioritizedRooms(engine,stock,{...filter,ratePlan:""},2).matches[0].offers.length,2)
 assert.deepEqual(prioritizedRooms(engine,stock,{...filter,ratePlan:"base"},2).matches[0].offers,[stock[0]])
})
test("un plan sin cupo deja alternativas visibles sin presentarlas como la promoción",()=>{
 const {matches,alternatives}=prioritizedRooms(engine,[stock[0],stock[2]],filter,2)
 assert.equal(matches.length,0)
 assert.deepEqual(alternatives.flatMap(x=>x.offers),[stock[0],stock[2]])
 assert.equal(prioritizedRooms({room_type_rules:{[room]:{enabled:false}}},stock,filter,2).matches.length,0)
})
test("el acceso depende del motor, no del sitio ni de otros adicionales",()=>{
 for(const live of [true,false])for(const paid of [true,false])for(const site of [true,false]){
  const snapshot={subscription:{plan_code:"base",status:live?"active":"expired"},resolved_modules:{core_pms:true,booking_engine:paid,website_booking:site},entitlements:[{feature_code:"booking_engine",enabled:paid}]}
  assert.equal(moduleAllowed(snapshot,"booking_engine"),live&&paid)
 }
})
