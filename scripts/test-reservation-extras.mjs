import test from"node:test"
import assert from"node:assert/strict"
import{calculateReservationExtras,extraSelectionIssue}from"../app/pms-next/features/planning/reservationExtraModel.mjs"
const row={id:"11111111-1111-1111-1111-111111111111",unitPrice:8000,quantity:2,mode:"per_night"}
test("nights and quantities apply exactly once",()=>{assert.equal(calculateReservationExtras([row],3),48000);assert.equal(calculateReservationExtras([{...row,mode:"per_stay"}],3),16000);assert.equal(calculateReservationExtras([{...row,mode:"per_person_night"}],3),48000);assert.equal(calculateReservationExtras([],3),0)})
test("reject duplicates and invalid price or quantity",()=>{for(const rows of [[row,row],[{...row,quantity:0}],[{...row,unitPrice:-1}],[{...row,quantity:1.5}]])assert.throws(()=>calculateReservationExtras(rows,2))})
test("preserve agreed quote and group folio allocation",()=>{assert.equal(extraSelectionIssue({selectedExtras:[row],roomIds:[1]},2),"");assert.ok(extraSelectionIssue({selectedExtras:[row],quoteId:"x"},2));assert.ok(extraSelectionIssue({selectedExtras:[row],roomIds:[1,2]},2))})
