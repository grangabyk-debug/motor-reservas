import test from "node:test"
import assert from "node:assert/strict"
import { normalizeOta } from "../supabase/functions/hl-channel-sync-staging/ota.mjs"
import { buildChanges, runSync, validateMapping } from "../supabase/functions/hl-channel-sync-staging/sync.mjs"
import { adapters, channexCodes } from "../lib/distribution.mjs"

const id=i=>"d8aa8ac6-3351-428f-85cf-"+String(i).padStart(12,"0")
const property=id(1),plan=id(2),room=id(3),channel=id(4),lease=id(5),pid=id(6)
const start="2027-01-08",end="2027-01-09",dates=[start,end]
const job={property,pid,lease,queue:true}
const rooms=[{room,plan,valid:true,days:dates.map(d=>[d,150,4,1,0,false,false])}]
const inventory={start,end,rooms,currency:"ARS"}
const plans=[{id:plan,attributes:{property_id:property,room_type_id:room,currency:"ARS",rate_mode:"manual",sell_mode:"per_room"}}]
const links=source=>[{id:channel,attributes:{channel:adapters[source],properties:[property],is_active:false,rate_plans:[{rate_plan_id:plan}]}}]
const row=(source="EXP",i=0)=>({id:id(12+i),attributes:{property_id:property,booking_id:id(10),
  ota_name:adapters[source],unique_id:source+"-123456",channel_id:channel,status:"new",
  inserted_at:"2027-01-01T00:00:00Z",customer:{name:"Test"},notes:"IGNORE",guarantee:{token:"IGNORE"},
  currency:"ARS",amount:260,arrival_date:start,departure_date:"2027-01-10",rooms:[{
    room_type_id:room,rate_plan_id:plan,occupancy:{adults:2,children:1},days:{[start]:110,[end]:150}}]}})
const rules={rate:"150.00",stop_sell:true,min_stay_through:1,max_stay:0,closed_to_arrival:false,closed_to_departure:false}
const rates={[plan]:{[start]:rules,[end]:rules}}
const stock={[room]:{[start]:4,[end]:4}}
const normalize=(r,channels=links("EXP"))=>normalizeOta(r,property,channels,plans)

test("Every Channex source uses its own unshared closed link, never Despegar or raw card data",()=>{
  for (const code of channexCodes(null)) {
    const r=row(code)
    for(const status of ["new","modified","cancelled"]){
      r.attributes.status=status
      const value=normalize(r,links(code))
      assert.equal(value.source,code)
      assert.equal(value.status,status)
      assert.ok(!JSON.stringify(value).includes("IGNORE"))
      if(status!=="cancelled") assert.equal(value.rooms[0].amount,260)
    }
    assert.equal(normalizeOta(r,id(99),links(code),plans),null)
  }
  assert.equal(normalize(row("DDC")),null)
})
test("Unlinked, shared, ambiguous and cross-hotel bookings are refused",()=>{
  for(const patch of [{is_active:true},{properties:[property,id(16)]},{channel:'BookingCom'}]){
    const c=links("EXP"); Object.assign(c[0].attributes,patch);assert.equal(normalize(row(),c),null)
  }
  const r=row()
  r.attributes.channel_id=id(90)
  assert.equal(normalize(r),null)
  delete r.attributes.channel_id
  assert.ok(normalize(r))
  assert.equal(normalize(r,[...links("EXP"),...links("EXP")]),null)
  r.attributes.notes="HLQA-123456"
  assert.equal(normalize(r),null)
  const bad=row()
  bad.attributes.rooms[0].room_type_id=id(95)
  assert.throws(()=>normalize(bad))
  const multi=row()
  multi.attributes.rooms.push({...multi.attributes.rooms[0]})
  multi.attributes.amount=520
  assert.equal(normalize(multi).rooms.length,2)
})
test("PMS restriction changes stay closed, compact identical days and keep differing days separate",()=>{
  const next=structuredClone(inventory)
  next.rooms[0].days[0].splice(3,4,2,7,true,false)
  next.rooms[0].days[1].splice(3,4,2,7,false,true)
  const {locks,counts}=buildChanges(property,next,rates,stock)
  assert.equal(locks.length,2)
  assert.ok(locks.every(x=>x.stop_sell && x.min_stay_through===2 && x.max_stay===7 && !("rate" in x)))
  assert.equal(counts.length,0)
  assert.equal(buildChanges(property,inventory,rates,stock).locks.length,0)
})
function mock({feed=[],scan=true,save=async()=>({id:9}),units=stock,closed=links("EXP")}={}){
  const posted=[],calls=[],report={}
  const rpc=async(name,args)=>{
    calls.push(name)
    assert.equal(args.p_lease,lease)
    if(name==="hl_worker_batch") return {scan,generation:id(44)}
    if(name==="hl_worker_import")return save(args.e)
    assert.equal(name,"hl_worker_inventory");return inventory
  }
  const request=async(path,body)=>{
    if(body){posted.push([path,body]);return {data:[{type:"task",id:id(66)}]}}
    const url=new URL("https://example.invalid/"+path)
    assert.equal(url.searchParams.get("filter[property_id]"),property)
    const key=path.split("?")[0];calls.push(key)
    return {data:{"booking_revisions/feed":feed,channels:closed,rate_plans:plans,restrictions:rates,availability:units}[key]}
  }
  return {posted,calls,report,run:()=>runSync(job,rpc,request,report)}
}
test("A clean queue still consumes bookings and ACKs only after a commit, even when another booking fails",async()=>{
  const first=row(),second=row("EXP",1),third=row("EXP",2)
  third.attributes.booking_id=id(24)
  const m=mock({feed:[first,second,third],scan:false,save:async e=>e.booking===id(24)?{id:9}:null})
  await m.run()
  assert.equal(m.report.pending,2)
  assert.equal(m.report.received,1)
  assert.deepEqual(m.posted.map(p=>p[0]),["booking_revisions/"+third.id+"/ack"])
  const idle=mock({scan:false})
  await idle.run()
  assert.deepEqual(idle.calls,["booking_revisions/feed","hl_worker_batch"])
})
test("Batched changes record real task IDs and never open sales or acknowledge on an active link",async()=>{
  const m=mock({units:{}})
  await m.run()
  assert.deepEqual(m.report.tasks,[{id:id(66),operation:"availability"}])
  assert.equal(m.posted.length,1)
  const active=links("EXP");active[0].attributes.is_active=true
  const fail=mock({feed:[row()],closed:active})
  await assert.rejects(fail.run(),/channels/)
  assert.deepEqual(fail.posted,[])
  assert.ok(!fail.calls.includes("hl_worker_import"))
})
test("A derived channel plan may inherit the hotel plan and never becomes a second ARI target",()=>{
  const child={id:id(34),attributes:{currency:"ARS",rate_mode:"derived",inherit_rate:true,inherit_stop_sell:true},
    relationships:{property:{data:{id:property}},room_type:{data:{id:room}},channel:{data:{id:channel}},parent_rate_plan:{data:{id:plan}}}}
  const p=[...plans,child]
  assert.deepEqual(validateMapping(property,inventory,{data:p},{data:links("EXP")}),[])
  const r=row();r.attributes.rooms[0].rate_plan_id=child.id
  assert.equal(normalizeOta(r,property,links("EXP"),p).rooms[0].plan,plan)
})
