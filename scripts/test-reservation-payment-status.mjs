import test from "node:test"
import assert from "node:assert/strict"
import {validPayment,netPayment,paidTotal,paidByReservation,checkoutBalance,reservationAmounts} from "../app/pms-shared/core/paymentStatus.mjs"

test("rejected and cancelled payments never reduce outstanding balance",()=>{
  for(const estado of ["anulado","anulada","cancelado","cancelada","void","rechazado","rechazada","rejected","cancelled"," RECHAZADO "]){
    const row={estado,monto:100,refunded_amount:0,reserva_id:1}
    assert.equal(validPayment(row),false)
    assert.equal(netPayment(row),0)
    assert.equal(paidByReservation([row]).has(1),false)
  }
})
test("confirmed and approved payments retain accounting amount and refunds",()=>{
  assert.equal(netPayment({estado:"confirmado",monto:100,refunded_amount:30}),70)
  assert.equal(netPayment({estado:"approved",monto:15000,payment_amount:10,payment_currency:"USD"}),15000)
  assert.equal(netPayment({estado:"confirmado",monto:100,refunded_amount:100}),0)
  assert.equal(netPayment({estado:"confirmado",monto:100,refunded_amount:120}),0)
})
test("reservation totals match the common payment sum, separately by reservation",()=>{
  const rows=[{reserva_id:1,estado:"confirmado",monto:100,refunded_amount:20},{reserva_id:1,estado:"rechazado",monto:100},{reserva_id:2,estado:"approved",monto:50}]
  const map=paidByReservation(rows)
  assert.equal(map.get(1),80)
  assert.equal(map.get(2),50)
  assert.equal(map.get(1),paidTotal(rows.filter(row=>row.reserva_id===1)))
  assert.equal(paidTotal(rows),130)
})

test("checkout matches the existing server balance threshold",()=>{
  assert.deepEqual(checkoutBalance({precio_total:834979.12,paid:208744.78}),{total:834979.12,paid:208744.78,balance:626234.34,hasBalance:true})
  assert.equal(checkoutBalance({precio_total:100,paid:99.99}).hasBalance,false)
  assert.equal(checkoutBalance({precio_total:100,paid:99.98}).hasBalance,true)
  assert.equal(checkoutBalance({precio_total:100,paid:120}).balance,0)
})

import {buildChargeLines,selectedBalance,accountChargeBalance,allocatePaymentParts,verifyFreshChargeBalance} from "../app/pms-shared/features/finance/paymentChargeUtils.mjs"
const charge=(id,kind,total,status="active",folio="f1",key=id,created_at="")=>({id,source_type:kind,total,status,folio_id:folio,source_key:key,created_at,currency:"ARS"})
const payment=(id,monto,refunded_amount=0,estado="confirmado")=>({id,monto,refunded_amount,estado})
const alloc=(payment_id,folio_item_id,amount)=>({payment_id,folio_item_id,amount})
test("stay recalculation carries paid lodging to replacement room without touching extras; selection and split remain exact",()=>{
 const items=[charge("old","lodging",115702.479338,"void","old-room","lodging:59","1"),charge("garage1","parking",20000,"active","old-room","parking1","2"),charge("new","lodging",140000,"active","new-room","lodging:60","3"),charge("round","adjustment",.01,"active","old-room","round","4"),charge("garage2","parking",20000,"active","old-room","parking2","5")]
 const payments=[payment(184,70000)], allocations=[alloc(184,"old",70000)]
 const lines=buildChargeLines(items,allocations,payments,180000.01)
 assert.equal(lines.find(l=>l.id==="new").paid,70000);assert.equal(lines.find(l=>l.id==="new").remaining,70000)
 assert.deepEqual(lines.filter(l=>l.sourceType==="parking").map(l=>l.remaining),[20000,20000])
 assert.deepEqual(accountChargeBalance(lines,180000.01,payments),{pending:110000.01,chargePending:110000.01,consistent:true})
 const ids=new Set(lines.map(l=>l.id));assert.equal(selectedBalance(lines,ids),110000.01)
 ids.delete("garage1");assert.equal(selectedBalance(lines,ids),90000.01)
 ids.add("garage1");assert.equal(selectedBalance(lines,ids),110000.01)
 assert.equal(selectedBalance(lines,new Set()),0);assert.equal(selectedBalance(lines,new Set(["new"])),70000)
 const parts=allocatePaymentParts(lines,ids,[50000,60000.01]);assert.deepEqual(parts.map(part=>Math.round(part.reduce((s,a)=>s+a.amount,0)*100)/100),[50000,60000.01])
 assert.throws(()=>allocatePaymentParts(lines,ids,[110000.02]),/supera/)
 assert.throws(()=>allocatePaymentParts(lines,new Set(["new"]),[70000.01]),/supera/)
})
test("active allocations take precedence; historical and legacy credits net refunds, no double count",()=>{
 const items=[charge("old","lodging",100,"void"),charge("extra","parking",50),charge("new","lodging",100)]
 const payments=[payment(1,70,20),payment(2,40),payment(3,10),payment(4,99,0,"void")]
 const allocations=[alloc(1,"old",70),alloc(2,"extra",40),alloc(4,"new",99)]
 const lines=buildChargeLines(items,allocations,payments,150)
 assert.equal(lines.find(l=>l.id==="extra").paid,50)
 assert.equal(lines.find(l=>l.id==="new").paid,50)
 assert.equal(accountChargeBalance(lines,150,payments).pending,50)
 assert.equal(accountChargeBalance(lines,150,payments).consistent,true)
})
test("fully paid, overpaid, reduced charge and rounding differences do not permit overcollection",()=>{
 const items=[charge("old","lodging",100,"void"),charge("new","lodging",50)]
 for(const amount of [50,70]){const p=[payment(1,amount)];const lines=buildChargeLines(items,[alloc(1,"old",amount)],p,50);assert.equal(lines[0].remaining,0);assert.equal(accountChargeBalance(lines,50,p).consistent,true)}
 const mismatch=buildChargeLines([charge("x","lodging",50)],[],[],80)
 assert.equal(accountChargeBalance(mismatch,80,[]).consistent,false)
 const cent=buildChargeLines([charge("x","lodging",50)],[],[],50.01);assert.equal(accountChargeBalance(cent,50.01,[]).consistent,true)
})
test("fresh check rejects changed amount or allocations before attempting payment",async()=>{
 const items=[charge("x","lodging",100)],payments=[payment(1,40)],allocations=[alloc(1,"x",40)],lines=buildChargeLines(items,allocations,payments,100)
 const fake=(total,pays=payments,extra={})=>({from(table){const data={reservas:{precio_total:total,moneda:"ARS",estado:"confirmada",...extra},pagos:pays,hotel_folio_items:items,hotel_folio_item_payment_allocations:allocations}[table];const req={select(){return req},eq(){return req},single(){return req},then(resolve){return Promise.resolve({data,error:null}).then(resolve)}};return req}})
 await verifyFreshChargeBalance(fake(100),"property",1,100,40,lines,"ARS")
 const absence={no_show:true,no_show_penalty_status:"charged",no_show_penalty_amount:100}
 await assert.rejects(verifyFreshChargeBalance(fake(100,payments,absence),"property",1,100,40,lines,"ARS"),/cambió/)
 await verifyFreshChargeBalance(fake(400,payments,absence),"property",1,100,40,lines,"ARS",true)
 await assert.rejects(verifyFreshChargeBalance(fake(400,payments,{...absence,no_show_penalty_status:"waived"}),"property",1,100,40,lines,"ARS",true),/cambió/)
 await assert.rejects(verifyFreshChargeBalance(fake(110),"property",1,100,40,lines,"ARS"),/cambió/)
 await assert.rejects(verifyFreshChargeBalance(fake(100,[payment(1,50)]),"property",1,100,40,lines,"ARS"),/cambió/)
})

import{scopedPaymentLines,verifyFolioPaymentScope}from"../app/pms-shared/features/finance/paymentChargeUtils.mjs"
test("contextual collection is limited to an open folio and reconciles its balance",()=>{
 const items=[charge("a","lodging",100,"active","f1"),charge("b","service",50,"active","f2")],payments=[payment(1,20)],lines=buildChargeLines(items,[alloc(1,"b",20)],payments,150),folio={id:"f2",status:"open",currency:"ARS"}
 const scoped=verifyFolioPaymentScope(lines,items,[{folio_id:"f2",amount:20,currency:"ARS"}],folio,"ARS")
 assert.deepEqual(scoped.map(x=>x.id),["b"]);assert.equal(scoped[0].remaining,30)
 assert.deepEqual(allocatePaymentParts(scoped,new Set(["a","b"]),[30]),[[{folio_item_id:"b",amount:30}]])
 assert.throws(()=>verifyFolioPaymentScope(lines,items,[],folio,"ARS"),/conciliación/)
 assert.throws(()=>verifyFolioPaymentScope(lines,items,[],{...folio,status:"closed"},"ARS"),/abierto/)
 assert.equal(scopedPaymentLines(lines,null).length,2)
})

import{readFileSync}from"node:fs"
test("folio payment opens in place and cancellation never navigates to cash",()=>{const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8"),record=read("app/pms-next/features/reservations/ReservationRecordBase.jsx"),billing=read("app/pms-next/features/reservations/ReservationFolioBilling.jsx"),context=read("app/pms-next/features/reservations/ContextualFolioPayment.jsx");assert.match(record,/canRegisterPayment=\{allowedViews\.includes\("dailycash"\)\}/);assert.doesNotMatch(record,/function registerPayment\(folio\)\{navigateFromRecord/);assert.match(billing,/onClose=\{\(\)=>setPaymentFolioId\(null\)\}/);assert.match(context,/initialFolioId=\{folioId\}/);assert.match(context,/onClose=\{onClose\}/);assert.doesNotMatch(context,/onNavigate|\.insert\(|\.update\(/)})

import{planReplacedLodgingCredit,canCollectReservationFolios}from"../app/pms-next/features/reservations/folioReconciliationModel.mjs"
test("replacement lodging reconciliation preserves lodging allocation and does not pay unrelated extras",()=>{
 const reservation={id:1,habitacion_id:108,estado:"alojado",moneda:"ARS",precio_total:105750},folios=["old","new"].map(id=>({id,label:id,folio_type:"room",payer_type:"guest",payer_name:"QA",currency:"ARS",status:"open"})),items=[charge("old-lodging","lodging",45000,"void","old"),charge("parking","parking",15000,"active","old"),{...charge("new-lodging","lodging",90750,"active","new"),room_id:108}],payments=[{...payment(32,54450),moneda:"ARS",charge_allocations:[{folio_item_id:"old-lodging",amount:54450}]}],allocations=[{payment_id:32,folio_id:"old",amount:54450,currency:"ARS"}],fixture={reservation,folios,items,payments,allocations,documents:[]}
 const plan=planReplacedLodgingCredit(fixture);assert.equal(plan.transfer,54450);assert.equal(plan.pending,51300);assert.equal(plan.sourceApplied,0);assert.equal(plan.targetPending,36300);assert.equal(plan.sourcePending,15000)
 assert.deepEqual(plan.next,[{folio_item_id:"new-lodging",amount:54450}])
 const repaired=buildChargeLines(items,plan.next.map(a=>({...a,payment_id:32})),payments,105750)
 assert.equal(verifyFolioPaymentScope(repaired,items,[{folio_id:"new",amount:54450,currency:"ARS"}],folios[1],"ARS")[0].remaining,36300)
 assert.equal(repaired.find(l=>l.id==="parking").remaining,15000);assert.equal(accountChargeBalance(repaired,105750,payments).pending,51300);assert.deepEqual(allocatePaymentParts(repaired,new Set(["new-lodging","parking"]),[51300])[0].sort((a,b)=>a.folio_item_id.localeCompare(b.folio_item_id)),[{folio_item_id:"new-lodging",amount:36300},{folio_item_id:"parking",amount:15000}])
 const stats=new Map([["old",{charges:15000,paid:0}],["new",{charges:90750,paid:54450}]]);assert.equal(canCollectReservationFolios(folios,stats,"ARS"),true);assert.equal(canCollectReservationFolios([folios[0],{...folios[1],payer_name:"Otro"}],stats,"ARS"),false);assert.equal(canCollectReservationFolios([folios[0],{...folios[1],status:"closed"}],stats,"ARS"),false)
 for(const changed of [{documents:[{id:1}]},{payments:[{...payments[0],refunded_amount:1}]},{folios:[folios[0],{...folios[1],payer_name:"Otro"}]},{payments:[...payments,payment(2,1)]},{reservation:{...reservation,precio_total:105751}}])assert.equal(planReplacedLodgingCredit({...fixture,...changed}),null)
 assert.equal(planReplacedLodgingCredit({...fixture,payments:[{...payments[0],charge_allocations:plan.next}]}),null)
})

test("cash compares the no-show penalty to active charges, without overlooking real differences",()=>{
 const reservation={no_show:true,precio_total:900,no_show_penalty_status:"none"}
 const {total}=reservationAmounts(reservation)
 const voided=[{...charge("x","lodging",900),status:"void"}]
 assert.deepEqual(accountChargeBalance(buildChargeLines(voided,[],[],total),total,[]),{pending:0,chargePending:0,consistent:true})
 const actual=buildChargeLines([charge("fee","service",120)],[],[],total)
 assert.equal(accountChargeBalance(actual,total,[]).consistent,false)
 const gross=reservationAmounts({...reservation,no_show_penalty_status:"charged",no_show_penalty_amount:120}).total
 assert.equal(accountChargeBalance(actual,gross,[]).consistent,true)
 assert.equal(accountChargeBalance(actual,gross+5,[]).consistent,false)
})
