import test from"node:test"
import assert from"node:assert/strict"
import{guestQuota}from"../lib/transactionalEmail/guestQuota.mjs"
test("quota request uses server property and consume flag",async()=>{const admin={rpc:async(name,args)=>{assert.equal(name,"hl_guest_email_quota");assert.deepEqual(args,{p_property_id:"a",p_consume:true});return{data:{allowed:false,used:1000,limit:1000}}}};assert.equal((await guestQuota(admin,"a",true)).allowed,false)})
test("quota fails closed on missing or corrupt response",async()=>{await assert.rejects(()=>guestQuota(null,"a"));await assert.rejects(()=>guestQuota({rpc:async()=>({data:{allowed:true,used:1001,limit:1000}})},"a"));await assert.rejects(()=>guestQuota({rpc:async()=>({error:true})},"a"))})
