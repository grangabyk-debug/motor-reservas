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
test("An active channel blocks simulated OTA bookings before storage or acknowledgement",async()=>{
 const entry={attributes:{property_id:property,ota_name:"Expedia",unique_id:"EXP-987654",ota_reservation_code:"987654",
    notes:"HLQA-987654",customer:{name:"Prueba",surname:"Simulacion"}}}
 const calls=[]
 const req=async(path,body)=>{
   assert.equal(body,undefined)
   calls.push(path.split("?")[0])
   return {data:path.startsWith("channels")?[{id:"c",attributes:{properties:[property],is_active:true}}]:[entry]}
 }
 await assert.rejects(runSync(job,async()=>assert.fail("unexpected storage"),req,{}),/channels/)
 assert.deepEqual(calls,["booking_revisions/feed","channels"])
})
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

test("Only explicitly inactive, unshared connections with full pagination pass",()=>{
  const channel={id:"c",attributes:{is_active:false,properties:[property]}}
  const validate=(a,meta)=>validateMapping(property,inventory,{data:[plan]},{data:[a],meta})
  validate(channel,{total:1})
  for(const attr of [{is_active:true},{is_active:null},{properties:["other"]},{properties:[property,"other"]}])
    assert.throws(()=>validate({...channel,attributes:{...channel.attributes,...attr}}))
  assert.throws(()=>validate(channel,{total:2}))
})
test("Closed QA plans in other currencies cannot receive PMS amounts or change counts",()=>{
  const inv={...inventory,sandbox:[{plan:"qa",room:"room",currency:"USD",occupancy:2}]}
  const other={...plan,id:"qa",attributes:{...plan.attributes,currency:"USD",stop_sell:Array(7).fill(true),options:[{occupancy:2,is_primary:true}]}}
  const validate=(p,source=inv)=>validateMapping(property,source,{data:[plan,p]},{data:[]})
  validate(other)
  assert.deepEqual(buildChanges(property,inv,{},{}),buildChanges(property,inventory,{},{}))
  assert.throws(()=>validate(other,inventory))
  assert.throws(()=>validate({...other,id:"unregistered"}))
  assert.throws(()=>validate({...other,relationships:{}}))
  for(const attr of [{currency:"ARS"},{stop_sell:[true]},{stop_sell:Array(7).fill(false)},{options:[]}])
    assert.throws(()=>validate({...other,attributes:{...other.attributes,...attr}}))
})

test("Channel-generated children must inherit a closed QA parent and stay out of ARI", async()=>{
  const inv={...inventory,sandbox:[{plan:"qa",room:"room",currency:"USD",occupancy:2}]}
  const qa={...plan,id:"qa",attributes:{...plan.attributes,currency:"USD",stop_sell:Array(7).fill(true),options:[{occupancy:2,is_primary:true}]}}
  const channel={id:"c",attributes:{is_active:false,properties:[property],rate_plans:[{rate_plan_id:"qa"}]}}
  const child={id:"child",attributes:{currency:"USD",rate_mode:"derived",inherit_stop_sell:true,inherit_rate:true},
    relationships:{...plan.relationships,channel:{data:{id:"c"}},parent_rate_plan:{data:{id:"qa"}}}}
  const validate=p=>validateMapping(property,inv,{data:[plan,qa,p]},{data:[channel]})
  assert.deepEqual(validate(child),["qa","child"])
  assert.throws(()=>validate({...child,attributes:{...child.attributes,inherit_stop_sell:false}}))
  for(const key of ["channel","room_type","property","parent_rate_plan"])
    assert.throws(()=>validate({...child,relationships:{...child.relationships,[key]:{data:{id:"other"}}}}))
  const closed=Object.fromEntries(dates.map(d=>[d,{rate:"0.00",stop_sell:true}]))
  const posted=[]
  const request=async(path,body)=>{
    if(body){posted.push(body);return {data:[{}]}}
    return {data:{"booking_revisions/feed":[],rate_plans:[plan,qa,child],channels:[channel],
      restrictions:{...rates,qa:closed,child:closed},availability:{}}[path.split("?")[0]]}
  }
  const run=()=>runSync(job,async()=>inv,request,{})
  await run()
  assert.equal(posted.length,1)
  assert.ok(posted[0].values.every(x=>x.room_type_id==="room" && !x.rate_plan_id))
  closed[dates[1]].stop_sell=false
  await assert.rejects(run,/plan/)
  assert.equal(posted.length,1)
})
