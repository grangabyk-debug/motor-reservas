import test from "node:test"
import assert from "node:assert/strict"
import {byRate,guestIssues,hourLabel,displayRate} from "../app/book/[slug]/engineChoices.mjs"
import {bookingContactIssues} from "../lib/publicBookingValidation.mjs"
import {canAdd,bookingLines} from "../app/book/[slug]/basket.mjs"
const a={key:"A",type:"Suite",unit_id:"14",total:310,lowest_price:80,guests:2,children:0}
const b={...a,key:"B",unit_id:"16",total:270}
test("cada plan se despliega una vez y mantiene unidades y tarifas distintas",()=>{
 const rows=byRate([a,b,{...a,key:"P",rate_plan_id:"other"}])
 assert.equal(rows.length,2);assert.equal(rows[0].total,270)
 assert.deepEqual(rows[0].units,[a,b])
 assert.equal(byRate([{key:"other",type:"Sin selección"}])[0].units,undefined)
})
test("impide repetir una unidad con otro armado u oferta y la envía a confirmar",()=>{
 assert.equal(canAdd([a],{...a,key:"oferta"},{}),false)
 assert.equal(canAdd([a],b,{}),true)
 assert.equal(bookingLines([a],"ARS")[0].unit_id,"14")
})
test("los precios informativos no cambian el importe de la reserva",()=>{
 assert.equal(displayRate(a,3,"lowest")[0],80)
 assert.equal(displayRate(a,3,"average")[0],103.33)
 assert.equal(displayRate(a,3,"total")[0],310)
 assert.equal(bookingLines([a],"ARS")[0].expected_total,310)
})
test("teléfono opcional permite omisión pero conserva la validación de formato",()=>{
 const person={firstName:"Sol",lastName:"Paz",name:"Sol Paz",email:"sol@example.invalid"}
 assert.deepEqual(guestIssues(person,{phoneRequired:false},bookingContactIssues),{})
 assert.ok(guestIssues(person,{},bookingContactIssues).phone)
 assert.ok(guestIssues({...person,phone:"abc"},{phoneRequired:false},bookingContactIssues).phone)
 assert.ok(guestIssues({...person,lastName:""},{},bookingContactIssues).lastName)
})
test("formato horario de la llegada",()=>{
 assert.equal(hourLabel("00:30","12"),"12:30 a. m.")
 assert.equal(hourLabel("12","12"),"12:00 p. m.")
 assert.equal(hourLabel("17:30","24"),"17:30")
})
