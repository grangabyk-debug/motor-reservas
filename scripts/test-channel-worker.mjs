import test from "node:test"
import assert from "node:assert/strict"
import {validateMapping,buildChanges,runSync} from "../supabase/functions/hl-channel-sync-staging/sync.mjs"

const property="hotel", job={property,pid:"local",lease:"claim"}
const dates=["2027-02-08","2027-02-09","2027-02-10"]
const room={room:"room",plan:"plan",valid:true,days:dates.map((d,i)=>[d,72600,i===2?4:3])}
const inventory={rooms:[room],currency:"ARS",start:dates[0],end:dates[2]}
const plan={id:"plan",attributes:{currency:"ARS",rate_mode:"manual",sell_mode:"per_room"},
  relationships:{property:{data:{id:property}},room_type:{data:{id:"room"}}}}
const rates={plan:Object.fromEntries(dates.map(d=>[d,{rate:"72600.00",stop_sell:true}]))}
const stock={room:Object.fromEntries(room.days.map(([d,,n])=>[d,n]))}
test("Only matching per-room plans, with no connected channels",()=>{
  const valid=(p,channels={data:[]})=>validateMapping(property,inventory,{data:[p]},channels)
  valid(plan)
  assert.throws(()=>valid(plan,{data:[{is_active:true}]}))
  assert.throws(()=>valid(plan,{data:[],meta:{total:1}}))
  assert.throws(()=>valid({...plan,relationships:{}}))
  assert.throws(()=>valid({...plan,attributes:{...plan.attributes,currency:"GBP"}}))
})
test("Close first, decimal major units, compact inclusive ranges and no repeat writes",()=>{
  const start=buildChanges(property,inventory,{}, {})
  assert.deepEqual(start.locks,[{property_id:property,rate_plan_id:"plan",rate:"72600.00",stop_sell:true,date_from:dates[0],date_to:dates[2]}])
  assert.deepEqual(start.counts.map(c=>c.availability),[3,4])
  const expected=buildChanges(property,inventory,rates,stock)
  assert.deepEqual(expected,{locks:[],counts:[],verified:3,missing:0})
  const modified=structuredClone(inventory)
  modified.rooms[0].days[2][2]=3
  assert.equal(buildChanges(property,modified,rates,stock).counts[0].date_from,dates[2])
  modified.rooms[0].days.forEach(day=>day[2]=4)
  assert.equal(buildChanges(property,modified,rates,stock).counts[0].date_to,dates[1])
  modified.rooms[0].days[0][1]=null
  assert.equal(buildChanges(property,modified,rates,stock).counts[0].availability,0)
})
test("An accepted restriction is read back before any inventory is submitted",async()=>{
  const sent=[]
  let remote={}, units={}, warnings=[]
  const request=async(path,body)=>{
    if(body) { sent.push(path); return {data:[{}],meta:{warnings}} }
    return {data:{"booking_revisions/feed":[],rate_plans:[plan],channels:[],restrictions:remote,availability:units}[path.split("?")[0]]}
  }
  const run=async()=>{const report={};await runSync(job,async()=>inventory,request,report);return report.phase}
  assert.equal(await run(),"verifying")
  assert.deepEqual(sent,["restrictions"])
  remote=rates
  assert.equal(await run(),"verifying")
  units=stock
  assert.equal(await run(),"verified")
  assert.deepEqual(sent,["restrictions","availability"])
  remote={}
  warnings=[{}]
  await assert.rejects(run,/warning/)
})
test("Failed revisions are not acknowledged and do not block unrelated bookings",async()=>{
  const event=(n,id)=>({id:String(n).repeat(36),attributes:{property_id:property,unique_id:"OFL-"+id,
    booking_id:id,status:"cancelled",inserted_at:"2027-01-01T10:01:02Z"}})
  const sent=[],report={}
  await runSync(job,async (name,args)=>{
    if(name==="hl_worker_inventory") return inventory
    return args.e.booking==="b"?{id:1}:null
  },async(path,body)=>{
    if(body) {sent.push(path); return {}}
    return {data:{"booking_revisions/feed":[event(1,"a"),event(2,"a"),event(3,"b")],rate_plans:[plan],channels:[],restrictions:rates,availability:stock}[path.split("?")[0]]}
  },report)
  assert.equal(report.pending,2)
  assert.equal(report.received,1)
  assert.deepEqual(sent,["booking_revisions/"+("3".repeat(36))+"/ack"])
})
