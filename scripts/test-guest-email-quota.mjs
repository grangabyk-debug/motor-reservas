import test from"node:test"
import assert from"node:assert/strict"
import{guestQuota,recordGuestEmail,estimateExtra}from"../lib/transactionalEmail/guestQuota.mjs"
test("included allowance is not a hard limit",()=>{for(const [used,blocks,price] of [[0,0,0],[1000,0,0],[1001,1,500],[1100,1,500],[1101,2,1000],[2000,10,5000]]){const r=estimateExtra(used);assert.equal(r.blocks,blocks);assert.equal(r.estimatedArs,price)}})
test("meter reads overage without rejecting valid usage",async()=>{const admin={rpc:async(name,args)=>{assert.equal(name,"hl_guest_email_quota");assert.deepEqual(args,{p_property_id:"a"});return{data:{used:1101,limit:1000}}}};assert.equal((await guestQuota(admin,"a")).estimatedArs,1000)})
test("reject invalid counters but don't stop sending on missing usage recording",async()=>{await assert.rejects(()=>guestQuota(null,"a"));await assert.rejects(()=>guestQuota({rpc:async()=>({data:{used:-1,limit:1000}})},"a"));assert.equal(await recordGuestEmail(null,"a","bad"),false)})
test("record accepted provider ID through server RPC",async()=>{const id="11111111-1111-1111-1111-111111111111";const admin={rpc:async(name,args)=>{assert.equal(name,"hl_guest_email_record");assert.deepEqual(args,{p_property_id:"a",p_provider_id:id});return{data:true}}};assert.equal(await recordGuestEmail(admin,"a",id),true)})

import{readFileSync}from"node:fs"
const subscription=readFileSync(new URL("../app/pms-next/features/settings/SubscriptionPanel.jsx",import.meta.url),"utf8")
const meter=readFileSync(new URL("../app/pms-next/features/settings/GuestEmailUsage.jsx",import.meta.url),"utf8")
const layout=readFileSync(new URL("../app/pms-next/features/settings/subscription.module.css",import.meta.url),"utf8")
test("subscription keeps distinct sections and existing property-scoped billing and quota components",()=>{
 for(const id of ["overview","email","billing","addons"]){assert.ok(subscription.includes('tabsProps("'+id+'")'));assert.ok(subscription.includes('["'+id+'",'))}
 assert.ok(subscription.includes('role="tablist"'));assert.ok(subscription.includes('aria-controls='))
 assert.ok(subscription.includes('hidden:tab!==id'));assert.ok(layout.includes('.tabPanel[hidden]{display:none!important}'))
 assert.ok(subscription.includes('<CommercialBillingPanel key={propertyId} propertyId={propertyId} onSupport={onSupport}/>'))
 assert.ok(subscription.includes('<GuestEmailUsage key={propertyId} propertyId={propertyId} detailed/>'))
 assert.ok(subscription.includes('state.propertyId!==propertyId'))
})
test("meter distinguishes email usage from estimated charges and does not promise blocking or billing",()=>{
 for(const label of ["correos enviados","correos incluidos disponibles","El contador se reinicia","Importe estimado, no facturado","No se debita automáticamente","Podés seguir enviando."])assert.ok(meter.includes(label))
 assert.ok(meter.includes("useGuestEmailUsage(propertyId)"))
})

import{ADDONS}from"../app/marketing/planQuote.mjs"
test("additional module prices use the canonical commercial catalog without promising sales",()=>{
 assert.equal(ADDONS.length,13)
 assert.equal(new Set(ADDONS.map(a=>a.id)).size,ADDONS.length)
 for(const a of ADDONS){assert.ok(Number.isSafeInteger(a.monthly)&&a.monthly>0);assert.ok(["En desarrollo","En validación"].includes(a.status))}
 assert.ok(subscription.includes("ADDONS.map(a=>"))
 assert.ok(subscription.includes("money(a.monthly,LAUNCH_PLAN.currency)"))
 assert.ok(subscription.includes("ARS / mes"))
 assert.ok(subscription.includes("no pueden contratarse en línea"))
 assert.ok(!ADDONS.some(a=>a.id==="upselling"))
})
