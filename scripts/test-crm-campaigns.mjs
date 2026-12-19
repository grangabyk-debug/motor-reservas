import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {moduleAllowed} from "../app/pms-next/core/releaseProfile.mjs"
import {kinds,automated,createCampaign,audience,audienceTitle,personalize,design,rules,issues,reorder,gallery,schedule,safeLink,cleanSearch} from "../app/pms-next/features/growth/campaignModel.mjs"

const today="2026-12-18"
const create=type=>({...createCampaign(type,"Alojamiento","info@example.invalid"),name:"Escapada",subject:"Hola",...design(gallery[0])})
test("cinco tipos únicos y siete por evento quedan inactivos",()=>{
  assert.equal(Object.keys(kinds).filter(automated).length,7)
  assert.equal(Object.keys(kinds).filter(k=>!automated(k)).length,5)
  for(const k of Object.keys(kinds)){
    const d=create(k)
    assert.equal(d.timing,automated(k)?"event":"now")
    assert.ok(!("active" in d))
    if(k==="optin")d.link="https://example.invalid"
    assert.ok(!issues(d,today).some(Boolean))
  }
})
test("la galería solo copia el diseño y mantiene separada la audiencia",()=>{
  const a=create("welcome")
  assert.equal(a.segment,"inhouse")
  assert.deepEqual(Object.keys(design(a)),["method","theme","blocks"])
  assert.deepEqual(Object.keys(rules(a)),["segment","refine","exclude"])
  assert.equal(gallery.length,8)
  assert.ok(gallery.every(t=>t.blocks.length))
})
test("intersección de segmentos y exclusión opcional de reservas futuras",()=>{
  const stats={"all|all":{eligible:10},"vip|repeat":{total:9,eligible:5,future:2,blocked:1,invalid:1,missing:1,duplicates:1}}
  const d={segment:"vip",refine:"repeat",exclude:true}
  assert.deepEqual(audience(stats,d),{total:9,eligible:3,future:2,blocked:1,invalid:1,missing:1,duplicates:1})
  assert.equal(audience(stats,{...d,exclude:false}).eligible,5)
  assert.equal(audience(stats,{...d,segment:"loyal"}).eligible,0)
  assert.match(audienceTitle(d),/Recurrentes/)
})
test("la personalización no evalúa código ni procesa dos veces los nombres",()=>{
  assert.equal(personalize("Hola {{nombre}}, {{hotel}} · {{otro}}","Mi hotel","{{hotel}}"),"Hola {{hotel}}, Mi hotel · {{otro}}")
  assert.equal(cleanSearch("  HUÉSPED "),"huesped")
})
test("el orden de los bloques se edita sin alterar la plantilla",()=>{
  const original=[1,2,3]
  assert.deepEqual(reorder(original,2,0),[3,1,2])
  assert.deepEqual(reorder(original,0,-1),original)
  assert.deepEqual(original,[1,2,3])
})
test("la validación permite corregir un paso antes de la revisión",()=>{
  const d=create("event")
  assert.ok(issues({...d,subject:" "},today)[0])
  assert.ok(issues({...d,blocks:[]},today)[1])
  assert.ok(issues({...d,segment:"unknown"},today)[2])
  assert.ok(issues({...d,date:"2026-02-02",timing:"date"},today)[3])
  assert.ok(issues({...d,blocks:[...d.blocks,{kind:"button",text:"Ver",url:"javascript:void(0)"}]},today)[1])
  assert.equal(safeLink("http://example.invalid"),false)
  assert.equal(safeLink("https://name:password@example.invalid"),false)
})
test("programación por evento, fecha local y rango de días",()=>{
  const d=create("arrival")
  assert.equal(schedule(d),"3 días antes del check-in · 09:00")
  assert.ok(issues({...d,offset:"-1"},today)[3])
  assert.ok(issues({...d,offset:"366"},today)[3])
  assert.equal(schedule({...d,timing:"date",date:today}),"18/12/2026 · 09:00")
})
test("la recuperación OTA se limita al período posterior a la salida",()=>{
  const d=create("ota")
  assert.equal(issues({...d,offset:"30"},today)[3],"")
  assert.ok(issues({...d,offset:"31"},today)[3])
  assert.ok(issues({...d,event:"before"},today)[3])
})
test("el permiso CRM es independiente de inteligencia y requiere autorización",()=>{
  const snapshot={subscription:{plan_code:"base",status:"active"},resolved_modules:{core_pms:true,guest_crm:true},entitlements:[]}
  assert.equal(moduleAllowed(snapshot,"guest_crm"),false)
  snapshot.entitlements.push({feature_code:"guest_crm",enabled:true})
  assert.equal(moduleAllowed(snapshot,"guest_crm"),true)
  assert.equal(moduleAllowed(snapshot,"intelligence"),false)
})
test("la migración no ofrece envío, restringe por hotel, versión y módulo",()=>{
  const sql=readFileSync(new URL("../supabase/migrations/20261219002331_crm_campaign_drafts.sql",import.meta.url),"utf8")
  for(const s of ["enable row level security","private.property_has_module(pid,'guest_crm')","item.revision is distinct from","op not in ('read','save','archive','restore')","d.property_id=pid and d.id=ids","email_unsubscribed","email_suppressed","security invoker","auth.uid()","from public,anon,authenticated"])assert.ok(sql.includes(s),s)
  assert.doesNotMatch(sql,/cron\.|net\.http|pg_notify|insert into public\./i)
})
