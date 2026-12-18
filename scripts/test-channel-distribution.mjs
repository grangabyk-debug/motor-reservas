import test from 'node:test'
import assert from 'node:assert/strict'
import {allowedCodes,scopedChannels,scopedRules,ruleInput,days} from '../lib/distribution.mjs'
test("Selected channels stay within the property's allowed catalog",()=>{
 assert.deepEqual(allowedCodes([]),[])
 assert.deepEqual(allowedCodes(["BDC","extra"]),["BDC"])
 assert.equal(allowedCodes(null).length,5)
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
