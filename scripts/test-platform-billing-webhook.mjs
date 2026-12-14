import test from"node:test"
import assert from"node:assert/strict"
import{createHmac}from"node:crypto"
import{handleWebhookProbe,verifyProbeSignature}from"../lib/platformBilling/webhookProbe.mjs"
const secret="fixture-only",now=1797195600000,requestId="request-123",id="AbC123",ts=String(Math.floor(now/1000))
const sign=(stamp=ts,ident=id,key=secret)=>"ts="+stamp+",v1="+createHmac("sha256",key).update("id:"+ident.toLowerCase()+";request-id:"+requestId+";ts:"+stamp+";").digest("hex")
const request=(opts={})=>new Request("https://example.test/webhook?data.id="+(opts.query||id),{method:"POST",headers:{"content-type":"application/json","x-request-id":requestId,"x-signature":opts.signature??sign()},body:JSON.stringify(opts.body??{type:"subscription_preapproval",data:{id}})})
test("valid signed test notification acknowledges transport only",async()=>{let type;const r=await handleWebhookProbe(request(),{secret,now,onAccepted:v=>type=v});assert.equal(r.status,200);assert.equal(type,"subscription_preapproval");assert.deepEqual(await r.json(),{received:true,mode:"diagnostic_only",reconciled:false})})
test("reject wrong key, missing signature, stale timestamp, and modified query",async()=>{for(const opts of [{signature:sign(ts,id,"wrong")},{signature:""},{signature:sign(String(+ts-601))},{query:"other"},{query:id+"&data.id=other"}])assert.equal((await handleWebhookProbe(request(opts),{secret,now})).status,401)})
test("validate both timestamp units and reject duplicate signature parts",()=>{const args={secret,requestId,id,now};assert.equal(verifyProbeSignature({...args,signature:sign(String(now))}),true);assert.equal(verifyProbeSignature({...args,signature:sign()+",ts="+ts}),false)})
test("reject unsupported topic, body id mismatch and oversized input",async()=>{for(const body of [{type:"unknown",data:{id}},{type:"payment",data:{id:"other"}},{type:"payment",data:{id},extra:"x".repeat(17000)}])assert.equal((await handleWebhookProbe(request({body}),{secret,now})).status,400)})
test("no secret fails closed",async()=>assert.equal((await handleWebhookProbe(request(),{now})).status,503))
