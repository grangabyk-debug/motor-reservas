import test from 'node:test'
import assert from 'node:assert/strict'
import {channexCodes,adapters,usesHotelIdWizard,allowedCodes,scopedChannels,scopedRules,ruleInput,days} from '../lib/distribution.mjs'
test("Selected channels stay within the property's allowed catalog",()=>{
 assert.deepEqual(allowedCodes([]),[])
 assert.deepEqual(allowedCodes(["BDC","extra"]),["BDC"])
 assert.equal(allowedCodes(null).length,12)
 assert.deepEqual(allowedCodes(["BDC","ABB","EXP","DDC","AGO"]),["BDC","ABB","EXP","DDC","AGO"])
})
test("Seven new channels have property-scoped native setup and exact adapter identities",()=>{
 const next = {"CTP":"CTrip","HWL":"Hostelworld","WEB":"WebBeds","HOP":"Hopper","TRK":"Traveloka","HPC":"Hipcamp","GHA":"GoogleHotelARI"}
 const row = (channel, property="A")=>({id:"c",attributes:{channel,properties:[property],is_active:false}})
 for(const [code,adapter] of Object.entries(next)){
   assert.equal(adapters[code],adapter)
   assert.equal(usesHotelIdWizard(code),false)
   const result=scopedChannels([row(adapter),row(adapter,"B"),row("HopperHomes"),row("GoogleHotelAds")],"A",allowedCodes([code]))
   assert.deepEqual(result.map(x=>x.code),[code])
   assert.equal(result[0].active,false)
   assert.deepEqual(scopedChannels([row(adapter)],"A",["BDC"]),[])
 }
 assert.equal(usesHotelIdWizard("ABB"),false)
 assert.equal(usesHotelIdWizard("BDC"),true)
})
test("Despegar is isolated from Channex sessions and identifier-based mapping",async()=>{
 assert.deepEqual(channexCodes(["DDC"]),[])
 assert.deepEqual(channexCodes(["DDC","BDC"]),["BDC"])
 assert.equal(channexCodes(null).length,11)
 assert.equal(usesHotelIdWizard("DDC"),false)
 assert.equal(adapters.DDC,undefined)
 assert.deepEqual(scopedChannels([{id:"d",attributes:{channel:"DDC",properties:["a"]}}],"a",["DDC"]),[])
 let called=false
 await assert.rejects(inspect({code:"DDC",hotel:"123",user:"foo",password:"bar"},async()=>{called=true}))
 assert.equal(called,false)
})
test("Channel responses exclude foreign and unmapped identities and strip settings",()=>{
 const row=(channel,properties)=>({id:"c",attributes:{settings:{private:"secret"},channel,properties,is_active:true,title:"Local",rate_plans:[{}],currency:"ARS"}})
 const result=scopedChannels([row("BDC",["A"]),row("BDC",["B"]),row("ABB",["A"]),row("BDC",[]),row("BDC",["A","B"])],"A",["BDC"])
 assert.equal(result.length,2)
 assert.equal(result[0].mapped,1)
 assert.equal(result[1].shared,true)
 assert.equal(result[1].title,"")
 assert.equal(JSON.stringify(result).includes("secret"),false)
})
const valid={title:"Temporada",type:"close_out",start_date:"2027-01-02",end_date:"2027-01-03",affected_channels:["c"],affected_room_types:["r"],days}
test("Only selected dates, channels and categories go to distribution",()=>{
 const encode=patch=>ruleInput({...valid,...patch},"A",["c"],["r"])
 assert.deepEqual(encode({property_id:"B",value:44}),{...valid,property_id:"A"})
 for(const patch of [{start_date:"2027-02-30"},{end_date:"2027-01-01"},{days:[]},{days:["x"]},{affected_channels:[]},{affected_room_types:["other"]},{type:"max_availability",value:-1},{type:"invalid"}])assert.equal(encode(patch),null)
 for(const type of ["availability_offset","max_availability"])assert.equal(encode({type,value:2}).value,2)
})
test("Foreign rules or rules spanning unknown channels cannot be modified",()=>{
 const row=(id,channels)=>({id:"rule",relationships:{property:{data:{id}}},attributes:{...valid,affected_channels:channels}})
 const rows=scopedRules([row("A",["c"]),row("B",["c"]),row("A",["c","other"])],"A",["c"],["r"])
 assert.equal(rows.length,1)
})

import {inspect,normalize,buildPlans,attachPlans,credentials} from "../lib/channelMapping.mjs"
const mapping={pricing_type:"OBP",rooms:[{id:12,title:"Suite",rates:[{id:44,occupancies:[1,2,3]},{id:45,readonly:true,occupancies:[2]}]}]}
const inventory=normalize(mapping,"USD")
const row={id:"local",room:"12",plan:"44",occupancy:2,adjust:{unit:"+%",amount:"10"}}
const payload={hotel:"123456",code:"BDC",pricing:"OBP",currency:"USD",rows:[row]}
const local=[{id:"local",capacity:2,base_price:100}]
test("Provider identifiers and settings are translated without leaking credentials", async()=>{
 for(const [code,adapter] of Object.entries({BDC:"BookingCom",EXP:"Expedia",AGO:"Agoda"})){
 const calls=[]
 const result=await inspect({...payload,code,user:"test",password:"hidden"},async(path,{body})=>{
 assert.equal(body.channel,adapter)
 assert.equal(body.settings.hotel_id,payload.hotel)
 assert.equal(!!body.settings.password,false)
 calls.push(path)
 return {data:path.endsWith("test_connection")?{success:true}:path.endsWith("connection_details")?{attributes:{currency:"USD"}}:mapping}
 })
 assert.equal(result.rooms[0].rates.length,1)
 assert.equal(JSON.stringify(result).includes("hidden"),false)
 assert.equal(calls.length,3)
 assert.equal(scopedChannels([{id:"one",attributes:{channel:adapter,properties:["p"]}}],"p",[code])[0].code,code)
 }
 await assert.rejects(inspect(payload,async()=>({data:{success:false}})))
 assert.throws(()=>credentials({...payload,code:"ABB"}))
 assert.throws(()=>credentials({...payload,code:"DDC"}))
})
test("Selected channel rates, occupancies and adjustments use server-side links",()=>{
 const plans=buildPlans(payload,inventory,local)
 assert.throws(()=>attachPlans(plans,[]))
 const result=attachPlans(plans,["rate_plan","room_type"].map(entity_type=>({entity_type,external_id:entity_type+"-own",local_key:"local"})))
 assert.deepEqual(result,[{rate_plan_id:"rate_plan-own",settings:{room_type_code:12,rate_plan_code:44,occupancy:2,primary_occ:true,pricing_type:"OBP",readonly:false,derived_option:{rate:[["increase_by_percent","10"]]}}}])
 for(const patch of [{id:"foreign"},{room:"bad"},{plan:"45"},{occupancy:3},{occupancy:0},{adjust:{unit:"-%",amount:"100"}},{adjust:{unit:"-",amount:"500"}},{adjust:{unit:"+",amount:"0.001"}}])assert.throws(()=>buildPlans({...payload,rows:[{...row,...patch}]},inventory,local))
 for(const patch of [{currency:"EUR"},{pricing:"Standard"},{rows:[]},{rows:[row,row]}])assert.throws(()=>buildPlans({...payload,...patch},inventory,[...local,...local]))
})
test("Standard hotel rate preserves alphanumeric identifiers and fixed discounts",()=>{
 const inv=normalize({pricing_type:"Standard",rooms:[{id:12,rates:[{id:"44A",max_persons:2}]}]},"USD")
 const [plan]=buildPlans({...payload,pricing:"Standard",code:"EXP",rows:[{...row,plan:"44A",adjust:{unit:"-",amount:"2.50"}}]},inv,local)
 assert.equal(plan.settings.rate_plan_code,"44A")
 assert.deepEqual(plan.settings.derived_option.rate,[["decrease_by_amount","2.50"]])
})
import {suggestMapping} from "../lib/channelMapping.mjs"
test("Capacity suggestions require an exact unique match and apply no markup",()=>{
 const eligible=[{id:"d",adults:2},{id:"t",adults:3},{id:"f",adults:4}]
 const rooms=[4,1,3,2].map(n=>({id:n,rates:[{id:n*2,occupancies:[n],title:"Standard"}]}))
 const rows=suggestMapping(eligible,{rooms})
 assert.deepEqual(rows.d,{room:"2",plan:"4",occupancy:2,adjust:{unit:"+%",amount:"0"}})
 assert.equal(rows.f.room,"4")
 assert.equal(rows.t.room,"3")
 assert.equal(suggestMapping(eligible,{rooms:rooms.slice(1)}),null)
 assert.equal(suggestMapping(eligible,{rooms:[...rooms,rooms[0]]}),null)
 assert.equal(suggestMapping([...eligible,{adults:2,id:"x"}],{rooms}),null)
})
import {mappingError,matchesSavedMapping} from "../lib/channelMapping.mjs"
test("Mapping errors distinguish conflicts without forwarding provider data",()=>{
 assert.match(mappingError(Error("Channel Already Exists")),/ya existe/)
 assert.match(mappingError(Error("currency mismatch")),/moneda/)
 const msg=mappingError(Object.assign(Error("occupancy: invalid, password: hidden"),{status:422}))
 assert.match(msg,/422.*occupancy/)
 assert.doesNotMatch(msg,/password|hidden/)
})
import {suggestLimitedMapping} from "../lib/channelMapping.mjs"
test("Limited occupancy review never reuses a room or exceeds local capacity",()=>{
 const eligible=[{id:"d",adults:2},{id:"t",adults:3},{id:"f",adults:4}]
 const rooms=[1,2,4].map(n=>({id:n,rates:[{id:n,occupancies:[n]}]}))
 const choices=suggestLimitedMapping(eligible,{rooms})
 assert.deepEqual([choices.d.occupancy,choices.t.occupancy,choices.f.occupancy],[1,2,4])
 assert.equal(suggestLimitedMapping(eligible,{rooms:rooms.slice(0,2)}),null)
})
test("Only explicit channel conflicts identify a duplicate connection",()=>{
 const asError=details=>mappingError({status:422,providerErrors:{title:"Validation error",details}})
 assert.match(asError({settings:{hotel_id:["has been taken"]}}),/ya existe una conexión/)
 assert.match(asError({"rate_plans.0.rate_plan_id":["does not exist"]}),/Falta una referencia.*rate_plan_id/)
 assert.match(asError({title:["has already been taken"]}),/duplicado.*title/)
 for(const details of ["already exists","channel does not exist","exists", {rate_plans:[{occupancy:["already taken"]}]},{title:["already exists"]},{channel:{properties:["is in use"]}}])
   assert.doesNotMatch(asError(details),/ya existe una conexión/)
 assert.doesNotMatch(asError({password:["hidden"],hotel_id:["123456"]}),/password|hidden|123456/)
})
test("Ambiguous saves only reconcile exact inactive mappings",()=>{
 const plans=buildPlans(payload,inventory,local).map(({settings})=>({rate_plan_id:"p",settings}))
 const attrs={is_active:false,currency:"USD",settings:{hotel_id:payload.hotel},rate_plans:plans}
 const match=changes=>matchesSavedMapping({attributes:{...attrs,...changes}},payload.hotel,"USD",plans)
 assert.equal(match({}),true)
 for(const changes of [{is_active:true},{is_active:undefined},{currency:"EUR"},{settings:{hotel_id:"789"}},{rate_plans:[]},{rate_plans:[{...plans[0],settings:{...plans[0].settings,occupancy:1}}]},{rate_plans:[{...plans[0],settings:{...plans[0].settings,derived_option:null}}]}])
   assert.equal(match(changes),false)
})
test("JSON API error titles never create a fictitious title field",()=>{
 const msg=details=>mappingError({status:422,providerErrors:{title:"Validation Error",code:"validation_error",details}})
 assert.doesNotMatch(msg({base:["already exists"]}),/title|ya existe una conexión/)
 assert.match(msg({base:["Channel with these settings already exists"]}),/ya existe una conexión/)
 assert.match(msg({title:["has already been taken"]}),/duplicado.*title/)
 assert.doesNotMatch(msg({settings:["already exists"]}),/title|ya existe una conexión/)
 assert.match(msg({settings:["already exists"]}),/settings/)
})
import {sandboxPlans,supportsCurrencyTest} from "../lib/channelSandbox.mjs"
test("Foreign currency sandbox is limited to staging previews",()=>{
 assert.equal(supportsCurrencyTest("preview","staging","BDC","ARS","GBP"),true)
 for(const args of [["production","staging","BDC","ARS","GBP"],["preview","live","BDC","ARS","GBP"],["preview","staging","BDC","GBP","GBP"],["preview","staging","AGO","ARS","GBP"]])
  assert.equal(supportsCurrencyTest(...args),false)
})
test("Closed sandbox plans stay isolated, survive interrupted inserts and reuse the same IDs",async()=>{
 const links=[],remote=[]
 const plans=[1,2,3].map(n=>{
   links.push({entity_type:"room_type",local_key:String(n),external_id:"room"+n},{entity_type:"rate_plan",local_key:String(n),external_id:"ARS"+n})
   return {local:String(n),settings:{occupancy:n}}
 })
 const args={pid:"a",hub:{id:"hub",property_id:"a",external_property_id:"ext",mode:"staging"},plans,links,currency:"GBP",
  db:{from(){return {insert:x=>{links.push(x);return {}}}}},
  request:async(path,opts)=>{
   assert.ok(path.startsWith("/api/v1/rate_plans"))
   if(opts){
    const a=opts.body.rate_plan
    assert.equal(a.currency,"GBP")
    assert.deepEqual(a.stop_sell,Array(7).fill(true))
    assert.equal(a.options[0].rate,0)
    const data={id:"gbp"+remote.length,attributes:a,relationships:{property:{data:{id:a.property_id}},room_type:{data:{id:a.room_type_id}}}}
    remote.push(data)
    return {data}
   }
   return {data:path.includes("?")?remote:remote.find(x=>path.endsWith("/"+x.id))}
  }}
 const expected=await sandboxPlans(args)
 assert.deepEqual(expected.map(x=>x.rate_plan_id),["gbp0","gbp1","gbp2"])
 links.pop()
 assert.deepEqual(await sandboxPlans(args),expected)
 assert.equal(remote.length,3)
 assert.equal(links.length,9)
 await assert.rejects(sandboxPlans({...args,pid:"other"}))
 const first=remote[0]
 for(const attrs of [{currency:"ARS"},{stop_sell:[]},{stop_sell:Array(7).fill(false)},{options:[]}]){
  const prev=first.attributes
  first.attributes={...prev,...attrs}
  await assert.rejects(sandboxPlans(args))
  first.attributes=prev
 }
 first.relationships.property.data.id="another"
 await assert.rejects(sandboxPlans(args))
})

test("Airbnb descriptor and legacy spelling preserve property and allow-list checks",()=>{
  const rows=["AirBNB","Airbnb","ABB"].map(channel=>({id:channel,attributes:{channel,properties:["P"],is_active:false}}))
  assert.deepEqual(scopedChannels(rows,"P",["ABB"]).map(x=>x.code),["ABB","ABB","ABB"])
  assert.deepEqual(scopedChannels(rows,"Q",["ABB"]),[])
  assert.deepEqual(scopedChannels(rows,"P",["BDC"]),[])
})
