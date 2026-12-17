import test from "node:test"
import assert from "node:assert/strict"
import {roomRequest,propose,writeChoices,prices,validatePlans,applyPrices,offerQuery} from "../app/pms-next/features/planning/roomPlanModel.mjs"
import {extrasAllowed} from "../app/pms-next/features/planning/reservationExtrasModel.mjs"
const d={guests:3,start:"2027-02-01",end:"2027-02-05",roomAssignments:{1:{guests:2,rate:100},2:{guests:1,rate:100}},cancellationPolicyId:"default"}
const ids=["1","2"],{key,rooms}=roomRequest(d,ids)
const a={id:"a",application:"automatic",base_total:400,net_total:320,average:80,remaining:1,policy_id:null}
const b={...a,id:"b",application:"suggested",net_total:280}
const offers={1:[a,b],2:[a,b]}
test("no aplica sugerencias ni excede el cupo",()=>{
 const {chosen}=propose(rooms,offers,{},"")
 assert.deepEqual(chosen,{1:a})
 assert.deepEqual(prices({...d,roomPlans:chosen},ids,4),{before:800,after:720,delta:-80})
 assert.deepEqual(propose(rooms,offers,{1:null},"").chosen,{1:null,2:a})
})
test("código único, cambio de política y plan vencido",()=>{
 const coded={...b,application:"code"},special={...a,policy_id:"strict"}
 assert.equal(propose(rooms,{1:[coded]},{},"AB").chosen[1],coded)
 assert.deepEqual(propose(rooms,{1:[special]},{},"").chosen,{})
 const applied=writeChoices(d,key,{1:special},{1:special})
 assert.equal(applied.cancellationPolicyId,"strict")
 assert.equal(writeChoices(applied,key,{},{}).cancellationPolicyId,"default")
 assert.deepEqual(propose(rooms,offers,{1:special},"").review,["1"])
})
test("ocupación y manuales",()=>{
 assert.equal(roomRequest({...d,minorCount:1},ids).ready,false)
 assert.equal(offerQuery("hotel",d,[{...rooms[0],manual:true},rooms[1]]).rooms.length,1)
 assert.equal(extrasAllowed(d,2),true)
 assert.equal(extrasAllowed({...d,quoteId:1},2),false)
})
test("se vuelve a cotizar antes de guardar",async()=>{
 const q=writeChoices(d,key,{1:a},{})
 const api={rpc:async()=>({data:offers})}
 const plans=await validatePlans(api,"hotel",q,[1,2],{})
 const details=[{habitacion_id:1},{habitacion_id:2}]
 applyPrices(details,plans,q)
 assert.equal(details[0].tarifa_noche,80)
 assert.equal(details[1].rate_plan_id,undefined)
 await assert.rejects(validatePlans(api,"hotel",{...q,discountType:"percent",discountValue:10},ids,{}))
 await assert.rejects(validatePlans(api,"hotel",{...q,roomPlans:{1:b,2:{...a,net_total:100}}},ids,{}))
})

import {segmentDrafts,saveConsecutive} from "../app/pms-next/features/planning/consecutiveStayModel.mjs"
const split={...d,minorCount:1,splitStay:{segments:[
 {roomId:"1",name:"Uno",start:d.start,end:"2027-02-03",nights:2,net:270},
 {roomId:"2",name:"Dos",start:"2027-02-03",end:d.end,nights:2,net:300}
]}}
test("los tramos mantienen la ocupación y tienen tarifas independientes",()=>{
 const [a,b]=segmentDrafts(split)
 assert.equal(a.rate,135)
 assert.equal(b.rate,150)
 assert.equal(a.roomAssignments[1].guests,3)
 assert.equal(b.roomMinors[2],1)
 assert.equal(a.end,b.start)
 assert.throws(()=>segmentDrafts({...split,directPlanCode:"OTA"}))
 assert.throws(()=>segmentDrafts({...split,extraLines:[{}]}))
 assert.throws(()=>segmentDrafts({...split,end:"2027-02-07"}))
})
test("no hay escritura parcial si el segundo tramo no supera la validación",async()=>{
 let writes=0
 const client={rpc:async(name,body)=>{writes++;assert.equal(name,"hl_create_consecutive_stays");assert.equal(body.first_stay.end,body.second_stay.start);return {data:{id:4,second_id:5}}}}
 await assert.rejects(saveConsecutive(split,r=>{if(r.roomId==="2")throw Error("ya no disponible");return {payload:r}},client))
 assert.equal(writes,0)
 const result=await saveConsecutive(split,r=>({payload:r}),client)
 assert.equal(result.second_id,5)
 assert.equal(writes,1)
})
