import test from "node:test"
import assert from "node:assert/strict"
import {normalizeCrs,receiveCrs} from "../lib/channelCrs.mjs"
const entry={id:"22222222-1111-4111-8111-222222222222",attributes:{property_id:"hotel",booking_id:"booking",unique_id:"OFL-123",status:"new",inserted_at:"2027-01-01T10:00:00",arrival_date:"2027-01-02",departure_date:"2027-01-03",currency:"ARS",amount:"100",customer:{name:"QA",mail:"private"},rooms:[{room_type_id:"room",rate_plan_id:"rate",days:{"2027-01-02":"100"},occupancy:{adults:2}}]}}
test("Only scoped offline events with minimal data",()=>{
 assert.equal(normalizeCrs(entry,"other"),null)
 assert.equal(normalizeCrs({...entry,attributes:{...entry.attributes,unique_id:"BDC-1"}},"hotel"),null)
 assert.ok(!JSON.stringify(normalizeCrs(entry,"hotel")).includes("private"))
 for(const patch of [{amount:50},{payment_collect:"ota"},{rooms:[]},{deposits:[{}]}])
  assert.throws(()=>normalizeCrs({...entry,attributes:{...entry.attributes,...patch}},"hotel"))
})
test("Never acknowledge failed storage or a foreign property",async()=>{
 const sent=[]
 const ack=async id=>sent.push(id)
 await assert.rejects(receiveCrs([entry],"hotel",async()=>null,ack))
 await receiveCrs([entry],"other",async()=>({id:1}),ack)
 assert.deepEqual(sent,[])
 assert.equal(await receiveCrs([entry],"hotel",async()=>({id:1}),ack),1)
 assert.deepEqual(sent,[entry.id])
})

test("Only deliberately labelled CRS samples can enter the closed staging trial",async()=>{
 for(const [code,ota_name] of [
   ["ABB", "AirBNB"],
   ["EXP", "Expedia"],
   ["AGO", "Agoda"],
   ["CTP", "Ctrip"], // Booking CRS spelling, distinct from the CTrip adapter
   ["HWL", "Hostelworld"],
   ["WEB", "WebBeds"],
   ["HOP", "Hopper"],
   ["TRK", "Traveloka"],
   ["HPC", "Hipcamp"],
   ["GHA", "GoogleHotelARI"],
 ]){
  const base={...entry.attributes,ota_name,unique_id:code+"-987654",ota_reservation_code:"987654",
    notes:"HLQA-987654",customer:{name:"Prueba",surname:"Simulacion"}}
  const row={...entry,attributes:base}
  assert.equal(normalizeCrs(row,"hotel"),null)
  assert.equal(normalizeCrs(row,"other",true),null)
  for (const status of ["new","modified","cancelled"]){
    const e=normalizeCrs({...row,attributes:{...base,status}},"hotel",true)
    assert.equal(e.simulation,code)
    assert.equal(e.code,base.unique_id)
    assert.equal(e.status,status)
    assert.equal("notes" in e,false)
  }
  for(const patch of [{channel_id:"linked"},{notes:null},{customer:{}},{ota_name:"other"},{ota_name:"Hopper Homes"},{ota_name:"Google Hotel Ads"},
    {ota_name:{}},{ota_reservation_code:"000000"},{unique_id:"BDC-987654"}])
    assert.equal(normalizeCrs({...row,attributes:{...base,...patch}},"hotel",true),null)
  assert.equal(normalizeCrs({...row,relationships:{channel:{data:{id:"linked"}}}},"hotel",true),null)
  const sent=[]
  await assert.rejects(receiveCrs([row],"hotel",async()=>{throw Error("not enrolled")},id=>sent.push(id),true))
  assert.deepEqual(sent,[])
 }
})
