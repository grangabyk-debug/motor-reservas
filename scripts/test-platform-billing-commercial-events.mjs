import test from "node:test";
import assert from "node:assert/strict";
import {accessDecision,providerReader,reconcileCommercialEvent} from "../lib/platformBilling/commercialEventProcessor.mjs";
const due="2027-01-10T03:00:00.000Z",end="2027-02-10T03:00:00.000Z";
const period={startsAt:due,endsAt:end,dueAt:due};
test("7-day grace anchored to due date, not retry or webhook time",()=>{
 const b={period,balance:{state:"unpaid"}};
 assert.deepEqual(accessDecision({...b,now:Date.parse(due)}),{state:"grace",until:"2027-01-17T03:00:00.000Z"});
 assert.equal(accessDecision({...b,now:Date.parse("2027-01-17T03:00:00Z")}).state,"past_due");
 assert.equal(accessDecision({...b,now:Date.parse("2027-01-14T03:00:00Z")}).until,"2027-01-17T03:00:00.000Z");
});
test("trial, paid cancellation, administrative control and disputes",()=>{
 const now=Date.parse(due);
 assert.equal(accessDecision({now,trialEndsAt:end}).state,"trialing");
 assert.equal(accessDecision({now,trialEndsAt:end,accountEnabled:false}).state,"restricted");
 assert.deepEqual(accessDecision({now,period,balance:{state:"paid"},providerState:"cancelled"}),{state:"active",until:end,renewal:"cancelled"});
 assert.equal(accessDecision({now,period,balance:{state:"review"}}).state,"review");
 assert.equal(accessDecision({now}).state,"review");
});
test("reader only permits GET to fixed Mercado Pago resources",async()=>{
 const read=providerReader("APP_USR-example",async(url,opts)=>{assert.equal(opts.method,"GET");assert.equal(url,"https://api.mercadopago.com/preapproval/sub");return {ok:true,json:async()=>({id:"sub"})}});
 assert.deepEqual(await read("/preapproval/sub"),{id:"sub"});
 await assert.rejects(read("//example.com"));await assert.rejects(read("/preapproval/sub?foo=bar"));
});
test("unknown payment waits for known recurring invoice, never matches by amount",async()=>{
 const r=await reconcileCommercialEvent({event:{topic:"payment",resource_id:"123"},ledger:{chargeByPaymentId:async()=>null},read:()=>{throw Error("unexpected API call")}});
 assert.equal(r,"retry");
});
test("unknown subscription cannot activate a property",async()=>{
 const r=await reconcileCommercialEvent({event:{topic:"subscription_preapproval",resource_id:"sub"},ledger:{orderByProviderId:async()=>null},read:async()=>({id:"sub"})});
 assert.equal(r,"review");
});
