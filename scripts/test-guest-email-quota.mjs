import test from"node:test"
import assert from"node:assert/strict"
import{guestQuota,recordGuestEmail,estimateExtra}from"../lib/transactionalEmail/guestQuota.mjs"
test("included allowance is not a hard limit",()=>{for(const [used,blocks,price] of [[0,0,0],[1000,0,0],[1001,1,500],[1100,1,500],[1101,2,1000],[2000,10,5000]]){const r=estimateExtra(used);assert.equal(r.blocks,blocks);assert.equal(r.estimatedArs,price)}})
test("meter reads overage without rejecting valid usage",async()=>{const admin={rpc:async(name,args)=>{assert.equal(name,"hl_guest_email_quota");assert.deepEqual(args,{p_property_id:"a"});return{data:{used:1101,limit:1000}}}};assert.equal((await guestQuota(admin,"a")).estimatedArs,1000)})
test("reject invalid counters but don't stop sending on missing usage recording",async()=>{await assert.rejects(()=>guestQuota(null,"a"));await assert.rejects(()=>guestQuota({rpc:async()=>({data:{used:-1,limit:1000}})},"a"));assert.equal(await recordGuestEmail(null,"a","bad"),false)})
test("record accepted provider ID through server RPC",async()=>{const id="11111111-1111-1111-1111-111111111111";const admin={rpc:async(name,args)=>{assert.equal(name,"hl_guest_email_record");assert.deepEqual(args,{p_property_id:"a",p_provider_id:id});return{data:true}}};assert.equal(await recordGuestEmail(admin,"a",id),true)})
