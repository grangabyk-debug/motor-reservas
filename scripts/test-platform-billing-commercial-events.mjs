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

test("verified invoice preceding authorization schedules only the linked period",async()=>{
 const order={id:"order",propertyId:"p",providerSubscriptionId:"sub",payerId:"3",sellerId:"1",applicationId:"2",currency:"ARS",amountCents:5990000};
 const sub={id:"sub",external_reference:"HL-SUB-order",collector_id:1,application_id:2,payer_id:3,status:"authorized",last_modified:due,next_payment_date:end,auto_recurring:{currency_id:"ARS",transaction_amount:59900,frequency:1,frequency_type:"months"}};
 const charge={id:10,preapproval_id:"sub",type:"scheduled",currency_id:"ARS",transaction_amount:"59900.00",debit_date:due,payment:{id:11}};
 const payment={id:11,collector_id:1,payer:{id:3},live_mode:true,currency_id:"ARS",status:"approved",transaction_amount:59900,transaction_amount_refunded:0,date_last_updated:due};
 let saved=false;const dates=[];
 const ledger={orderByProviderId:async()=>order,periodByDue:async()=>saved?{id:"period",orderId:"order",propertyId:"p",currency:"ARS",amountCents:5990000,dueAt:due}:null,recordSubscription:async()=>{},schedulePeriod:async(o,d)=>{dates.push(d);saved=true;return "scheduled"},recordChargeAndPayment:async v=>assert.equal(v.payment.state,"approved"),applyAccess:async()=>{}};
 const read=async p=>({"/authorized_payments/10":charge,"/preapproval/sub":sub,"/v1/payments/11":payment})[p];
 assert.equal(await reconcileCommercialEvent({event:{topic:"subscription_authorized_payment",resource_id:"10"},ledger,read}),"processed");assert.deepEqual(dates,[due,end]);
});
