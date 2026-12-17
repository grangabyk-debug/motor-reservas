import test from "node:test"
import assert from "node:assert/strict"
import {people,sumMoney,canAdd,bookingLines} from "../app/book/[slug]/basket.mjs"
const first={type:"Doble",key:"a",total:100.09,guests:2,children:1,available_count:2,rooming:{matrimonial:1,individual:0}}
const second={type:"Suite",key:"b",total:75.02,guests:1,children:0,available_count:1,rate_plan_id:"plan"}
test("sumas por centavos y ocupaciones independientes",()=>{
 assert.equal(sumMoney([first,second]),175.11)
 assert.equal(people([first,second]),3)
})
test("límite compartido por categoría aunque cambien tarifa y camas",()=>{
 assert.equal(canAdd([first],{...first,key:"c"},{room_type_rules:{Doble:{public_limit:"1"}}}),false)
 assert.equal(canAdd([first],second,{}),true)
 assert.equal(canAdd([second],second,{}),false)
 assert.equal(canAdd(Array(10).fill(first),second,{}),false)
})
test("cada línea conserva su cotización, armado y ocupación",()=>{
 const lines=bookingLines([first,second],"ARS")
 assert.equal(lines[0].children,1)
 assert.deepEqual(lines[0].rooming,first.rooming)
 assert.equal(lines[1].rate_plan_id,"plan")
 assert.equal(lines[1].expected_total,75.02)
 assert.equal(lines[1].bed_layout_unspecified,true)
})
