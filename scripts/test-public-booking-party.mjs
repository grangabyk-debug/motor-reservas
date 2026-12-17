import test from "node:test"
import assert from "node:assert/strict"
import {bookingParty,validChildAges,resizeAges,publicSearchParams} from "../lib/publicBookingParty.mjs"
import {bookingLines} from "../app/book/[slug]/basket.mjs"
test("a child sharing a bed remains a guest, but does not need another place",()=>{
 assert.deepEqual(bookingParty(3,1,[24],36),{guests:3,adults:2,children:1,shared:1,places:2,paidChildren:0})
 assert.equal(bookingParty(3,1,[48],36).places,3)
 assert.equal(bookingParty(3,1,[0],-1).places,3)
 assert.equal(bookingParty(4,2,[12,72],36).paidChildren,1)
})
test("ages must be complete and shared children must each have an adult",()=>{
 assert.equal(bookingParty(3,2,[12,24],36),null)
 assert.equal(bookingParty(3,1,[null],36),null)
 assert.equal(validChildAges([216],1),false)
 assert.deepEqual(resizeAges([12],2),[12,null])
})
test("search and checkout preserve per-room ages without shrinking actual guest count",()=>{
 const params=publicSearchParams({guests:3,checkIn:"2027-01-01",checkOut:"2027-01-02"},{childAges:[24]},true)
 assert.equal(params.get("guests"),"3")
 assert.equal(params.get("child_ages_months"),"[24]")
 const lines=bookingLines([{type:"Doble",guests:3,children:1,childAges:[24],total:100},{type:"Triple",guests:3,children:1,childAges:[72],total:200}],"ARS")
 assert.equal(lines[0].guests,3)
 assert.deepEqual(lines[0].child_ages_months,[24])
 assert.deepEqual(lines[1].child_ages_months,[72])
})
