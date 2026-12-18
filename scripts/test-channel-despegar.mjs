import test from "node:test"
import assert from "node:assert/strict"
import { parse, envelope, find, closedPreview, reservationsFrom, roomsFrom } from "../lib/despegarXml.mjs"
import { connection, readSandbox } from "../lib/despegarSandbox.mjs"
import { runTrial, replay } from "../lib/despegarTrial.mjs"

const first="2027-05-08",second="2027-05-09"
const reply=(name,data)=>envelope(name,"<Success/>"+data,"v1")
const info=reply("OTA_HotelDescriptiveInfoRS",'<HotelDescriptiveContents><HotelDescriptiveContent HotelCode="91"><FacilityInfo><GuestRooms><GuestRoom ID="5"><TypeRoom Name="Doble &amp; jardín"/></GuestRoom></GuestRooms></FacilityInfo></HotelDescriptiveContent></HotelDescriptiveContents>')
const plans=reply("OTA_HotelAvailGetRS",'<AvailStatusMessages HotelCode="91"><AvailStatusMessage><StatusApplicationControl InvCode="5" RatePlanCode="4"/></AvailStatusMessage></AvailStatusMessages>')
const inbox=reply("OTA_ResRetrieveRS",'<ReservationsList><HotelReservation ResStatus="Cancel" LastModifyDateTime="2027-01-01T09:05:01Z"><ResGlobalInfo><HotelReservationIDs><HotelReservationID ResID_Type="14" ResID_Value="22"/></HotelReservationIDs><Comments><Comment><Text>ignored</Text></Comment></Comments></ResGlobalInfo></HotelReservation></ReservationsList>')
const env={VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"staging",DESPEGAR_SANDBOX_API_KEY:"test-only",
  DESPEGAR_SANDBOX_URL:"https://sandbox.despegar.com/v1/hotels/",DESPEGAR_SANDBOX_PROPERTIES:JSON.stringify({A:{username:"demo",password:"unused",hotel:"91"}})}

test("Direct connection is restricted to staging and an explicitly assigned property",async()=>{
 let calls=0
 for(const patch of [{VERCEL_ENV:"production"},{VERCEL_GIT_COMMIT_REF:"main"},{DESPEGAR_SANDBOX_API_KEY:""},
   {DESPEGAR_SANDBOX_API_KEY:"invalid\r\nname"},{DESPEGAR_SANDBOX_PROPERTIES:"{"},
   {DESPEGAR_SANDBOX_PROPERTIES:JSON.stringify({A:{username:"a",password:"b",hotel:"91"},B:{hotel:"91"}})},
   ...["http://sandbox.despegar.com/v1/hotels/","https://channel.despegar.com/v1/hotels/","https://sandbox.despegar.com.invalid/v1/hotels/","https://sandbox.despegar.com/v1/hotels/?force=1","https://sandbox.despegar.com/v1/hotels/availability/update"].map(DESPEGAR_SANDBOX_URL=>({DESPEGAR_SANDBOX_URL}))]){
    await assert.rejects(readSandbox({...env,...patch},"A",first,second,()=>calls++), /credentials/)
 }
 assert.equal(calls,0)
 assert.equal(connection(env,"B"),null)
})

test("Sandbox uses only scoped XML queries, no channel manager, writes or ACK",async()=>{
 const answers=[info,plans,reply("OTA_HotelInvCountRS",'<Inventories HotelCode="91"><Inventory/></Inventories>'),
   reply("OTA_HotelRatePlanRS",'<RatePlans HotelCode="91"><RatePlan RatePlanCode="4"><Rates><Rate InvCode="5"><BaseByGuestAmts><BaseByGuestAmt AmountAfterTax="55"/></BaseByGuestAmts></Rate></Rates></RatePlan></RatePlans>'),inbox]
 const paths=[]
 const result=await readSandbox(env,"A",first,second,(url,opts)=>{
   assert.equal(opts.method,"POST")
   assert.equal(opts.redirect,"error")
   assert.equal(opts.cache,"no-store")
   assert.equal(opts.headers["Content-Type"],"application/xml")
   assert.match(opts.headers.Authorization,/^Channel-User .*hotel=91$/)
   assert.ok(url.startsWith(env.DESPEGAR_SANDBOX_URL))
   assert.match(opts.body,/HotelCode="91"/)
   assert.doesNotMatch(opts.body,/NotifRQ|Undelivered|Status="Open"|unused/)
   paths.push(url.slice(env.DESPEGAR_SANDBOX_URL.length))
   return new Response(answers.shift())
 })
 assert.deepEqual(paths,["hotel-info/get","availability/list","inventory/get","rate-plans/get","reservations/get"])
 assert.deepEqual(result,{rooms:[{name:"Doble & jardín",plans:1}],inventory:1,rates:1,reservations:1})
 assert.doesNotMatch(JSON.stringify(result),/ignored|unused|test-only|22/)
})
test("Malformed, unconfirmed, partial and cross-property responses are rejected",async()=>{
 for(const data of [info.replace('HotelCode="91"','HotelCode="89"'),info.replace('<Success/>',''),info.replace('<Success/>','<Errors><Error/></Errors>'),
   info.replace('<Success/>','<Success/><Warnings><Warning/></Warnings>'),info.replace("www.despegar.com","example.invalid"),
   "<!DOCTYPE test>"+info,info.slice(0,-10),info+info]) assert.throws(()=>roomsFrom(data,"91"))
 assert.throws(()=>reservationsFrom(inbox.replace('Version="v1"','Version="v1" MoreIndicator="true"'),"91"),/pagination/)
 await assert.rejects(readSandbox(env,"A",first,second,()=>new Response("x",{status:401})),/remote/)
 await assert.rejects(readSandbox(env,"A",first,second,()=>new Response(info,{headers:{"content-length":"3000000"}})),/remote/)
})

test("Outgoing previews keep zero shared stock and close the rate without changing its currency",()=>{
 const input={hotel:"9",room:"1",plan:"45",amount:72600,date:first,currency:"ARS",adults:2}
 const {availability,rates}=closedPreview({...input,available:4,open:true})
 const stock=parse(availability,"OTA_HotelAvailNotifRQ","9",true)
 const [cap,limit]=find(stock,"AvailStatusMessage")
 assert.equal(cap.attrs.BookingLimit,"0")
 assert.equal(find(cap,"StatusApplicationControl")[0].attrs.RatePlanCode,undefined)
 assert.equal(find(limit,"StatusApplicationControl")[0].attrs.RatePlanCode,"45")
 assert.equal(find(limit,"RestrictionStatus")[0].attrs.Status,"Close")
 const price=parse(rates,"OTA_HotelRatePlanNotifRQ","9",true)
 assert.equal(find(price,"RatePlan")[0].attrs.CurrencyCode,"ARS")
 assert.equal(find(price,"BaseByGuestAmt")[0].attrs.AmountAfterTax,"72600.00")
 for (const patch of [{adults:0},{currency:'123'},{room:'"><invalid'},{date:'2027-02-29'},{amount:-1}])
   assert.throws(()=>closedPreview({...input,...patch}))
})

const days=[first,second].map(stay_date=>({stay_date,room_type:"Doble",available:4,base_price:60000}))
const link={hotel:"9",room:"6",plan:"2"}
test("Only matching inventory is used and the trial leaves the PMS data untouched",()=>{
 const before=structuredClone(days)
 const trial=runTrial([{name:"Doble",adults:2},{name:"Familiar",adults:4}],days,first,"ARS")
 assert.deepEqual(trial.results[0],{name:"Doble",capacity:4,restored:4,rate:60000,revisions:3,duplicates:1})
 assert.ok(trial.results[1].issue)
 assert.deepEqual(days,before)
 assert.ok(runTrial([{name:"Doble",adults:2}],days.map(x=>({...x,available:0})),first,"ARS").results[0].issue)
})
test("One record for book, modify, duplicate and cancel, with date-specific inventory recovery",()=>{
 const book={hotel:"9",id:"1",status:"Book",time:"2027-01-01T01:00:00Z",stays:[{...link,arrival:first,departure:"2027-05-10"}]}
 const change={...book,status:"Modify",time:"2027-01-01T02:00:00Z",stays:[{...link,arrival:first,departure:second}]}
 const cancel={...book,status:"Cancel",time:"2027-01-01T03:00:00Z",stays:[]}
 const state=replay([book,change,change,cancel],link,days)
 assert.deepEqual(state.trace.map(x=>x.left),[[3,3],[3,4],[4,4]])
 assert.equal(state.count,1)
 assert.equal(state.duplicates,1)
 for(const rows of [[cancel],[change],[book,cancel,change],[book,{...change,time:book.time}],[{...book,hotel:"8"}],[{...book,stays:[]}],[{...book,stays:[{...book.stays[0],plan:"3"}]}]])assert.throws(()=>replay(rows,link,days))
})
