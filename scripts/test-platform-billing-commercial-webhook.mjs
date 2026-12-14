import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {receiveCommercialEvent} from "../lib/platformBilling/commercialWebhookInbox.mjs";
const now=Date.parse("2026-12-14T03:00:00Z"),ts=String(now/1000),secret="mock-live-secret",requestId="request-1",id="123";
const signature=createHmac("sha256",secret).update("id:"+id+";request-id:"+requestId+";ts:"+ts+";").digest("hex");
const payload={type:"subscription_authorized_payment",data:{id},live_mode:true};
const req=(body=payload,sig=signature)=>new Request("https://www.habitacionllena.com/api/platform/billing/mercadopago/live-webhook?data.id="+id,{method:"POST",headers:{"x-request-id":requestId,"x-signature":"ts="+ts+",v1="+sig},body:JSON.stringify(body)});
test("only signed real events reach inbox, not payment state",async()=>{const rows=[];const r=await receiveCommercialEvent(req(),{enabled:true,secret,now,record:async row=>{rows.push(row);return true}});assert.equal(r.status,200);assert.deepEqual(await r.json(),{received:true,reconciled:false});assert.equal(rows[0].topic,payload.type);assert.equal(rows[0].resource_id,id);assert.equal(Object.keys(rows[0]).length,3)});
test("duplicate delivery yields identical idempotency key",async()=>{const keys=[];for(let i=0;i<2;i++)await receiveCommercialEvent(req(),{enabled:true,secret,now,record:async row=>{keys.push(row.event_key);return true}});assert.equal(keys[0],keys[1])});
test("reject bad signature, mismatched resource, test payload or disabled receiver",async()=>{const record=()=>{throw Error("must not persist")};for(const [request,options,expected] of [[req(payload,"0".repeat(64)),{},401],[req({...payload,data:{id:"456"}}),{},400],[req({...payload,live_mode:false}),{},400],[req(),{enabled:false},503]]){assert.equal((await receiveCommercialEvent(request,{enabled:true,secret,now,record,...options})).status,expected)}});
test("do not acknowledge failed persistence",async()=>{const r=await receiveCommercialEvent(req(),{enabled:true,secret,now,record:async()=>false});assert.equal(r.status,503)});

test("signed subscription simulator format is a resource hint, never a payment",async()=>{
 const app="1918093489692945",body={action:"updated",application_id:app,data:{id},date:"2021-11-01T02:02:02Z",entity:"preapproval",id,type:"subscription_preapproval",version:8};
 const rows=[],options={enabled:true,secret,now,applicationId:app,record:async row=>{rows.push(row);return true}};
 const r=await receiveCommercialEvent(req(body),options);assert.equal(r.status,200);assert.deepEqual(await r.json(),{received:true,reconciled:false});assert.equal(rows[0].topic,"subscription_preapproval");
 for(const b of [{...body,application_id:"other"},{...body,live_mode:false},{...body,type:"payment"},{...body,live_mode:true,application_id:"other"}])assert.equal((await receiveCommercialEvent(req(b),options)).status,400);
 assert.equal((await receiveCommercialEvent(req(body,"0".repeat(64)),options)).status,401);
 assert.equal(rows.length,1);
});
