import test from "node:test"
import assert from "node:assert/strict"
import {quoteToday,quoteValidityDays,QUOTE_VALIDITY_OPTIONS,quoteValidityLimit,adjustedQuoteValidity,validQuoteExpiry,effectiveQuoteExpiry,quoteStatus,formatQuoteExpiry,validQuoteEmail,quoteWhatsAppLink} from "../app/pms-next/features/quotes/quoteLifecycle.mjs"
import {buildQuoteText} from "../app/pms-next/features/quotes/quoteMessage.mjs"
import {deliverQuoteEmail} from "../app/api/hotel/quotes/email/delivery.mjs"
const today="2026-12-15"
test("default and allowed durations, always cap at arrival",()=>{assert.deepEqual(QUOTE_VALIDITY_OPTIONS,[15,30,60,90]);assert.equal(quoteValidityDays(null),15);assert.equal(quoteValidityDays(17),15);for(const days of QUOTE_VALIDITY_OPTIONS){assert.equal(quoteValidityLimit(today,days,today),today);assert.equal(quoteValidityLimit("2026-12-17",days,today),"2026-12-17")}assert.equal(quoteValidityLimit("2027-06-15",60,today),"2027-02-13");assert.equal(quoteValidityLimit("2027-06-15",90,today),"2027-03-15")})
test("chosen duration persists during date changes and earlier custom expiry is preserved",()=>{assert.equal(adjustedQuoteValidity({start:today,validityDays:30,validUntil:today},"2027-02-15",today),"2027-01-14");assert.equal(adjustedQuoteValidity({start:"2027-02-15",validityDays:30,validUntil:"2026-12-20"},"2027-02-20",today),"2026-12-20");assert.equal(validQuoteExpiry("2026-12-17","2026-12-16",90,today),false)})
test("past and historic accepted records, local date",()=>{const q={status:"sent",valid_until:"2026-12-17"};assert.equal(effectiveQuoteExpiry(q,today),today);assert.equal(quoteStatus(q,"2026-12-16",today),"expired");assert.equal(effectiveQuoteExpiry({...q,status:"accepted"},today),"2026-12-17");assert.equal(formatQuoteExpiry(today),"15/12/2026");assert.equal(quoteToday("America/Argentina/Buenos_Aires",new Date("2026-12-16T01:00:00Z")),today)})
test("quote text has expiry without extra clarification; internal notes excluded",()=>{const text=buildQuoteText({quote:{status:"draft",valid_until:today,quote_number:"QA",currency:"ARS",total:100,internal_notes:"PRIVATE"},group:{arrival_date:today,departure_date:"2026-12-16",contact_name:"QA"},quoteLines:[],propertyName:"QA"});assert.match(text,/Válido hasta: 15\/12\/2026\n/);assert.doesNotMatch(text,/PRIVATE/);assert.equal(validQuoteEmail(""),false);assert.equal(validQuoteEmail("qa@example.invalid"),true);assert.match(quoteWhatsAppLink("+54 9 11 1234 5678","test"),/^https:\/\/wa.me\/5491112345678\?text=/)})
test("provider acceptance triggers status and quota once; failure does not",async()=>{let calls=[];const options={apiKey:"dummy",from:"qa@example.invalid",to:"guest@example.invalid",subject:"QA",text:"QA",html:"QA",idempotencyKey:"test-id",markSent:async()=>{calls.push("mark");return true},recordUsage:async id=>calls.push(id)};const result=await deliverQuoteEmail({...options,fetcher:async(url,req)=>{assert.equal(req.headers["Idempotency-Key"],"test-id");assert.deepEqual(JSON.parse(req.body).to,["guest@example.invalid"]);return {ok:true,json:async()=>({id:"provider-id"})}}});assert.deepEqual(result,{sent:true,statusSaved:true,id:"provider-id"});assert.deepEqual(calls,["mark","provider-id"]);calls=[];await assert.rejects(deliverQuoteEmail({...options,fetcher:async()=>({ok:false,json:async()=>({})})}));assert.deepEqual(calls,[]);const partial=await deliverQuoteEmail({...options,markSent:async()=>false,fetcher:async()=>({ok:true,json:async()=>({id:"provider-id"})})});assert.equal(partial.statusSaved,false)})

import{quoteDefaultDays,normalizeQuoteWhatsApp}from"../app/pms-next/features/quotes/quoteLifecycle.mjs"
import{quoteFx,conversionRate,quoteLinesFor,quoteLineTotal,quoteCurrencyDraft}from"../app/pms-next/features/quotes/quotePricing.mjs"
test("separate saved defaults and currency switches recalculate validity",()=>{const defaults=quoteDefaultDays({quote_validity_days:60,quote_validity_days_usd:30});assert.deepEqual(defaults,{ARS:60,USD:30});assert.deepEqual(quoteDefaultDays({}),{ARS:15,USD:30});const d=quoteCurrencyDraft({start:"2027-01-13",currency:"ARS",validityDays:15},"USD",defaults,today,quoteValidityLimit);assert.equal(d.validityDays,30);assert.equal(d.validUntil,"2027-01-13")})
test("conversion uses hotel FX, tax and exact stored commercial unit; never relabel",()=>{const types=[{name:"Doble",freeRooms:[{quoteRate:100000},{quoteRate:110000}]}],taxes={enabled:true,vat_rate:21},fx={rate:1400,source:"manual",asOf:today};const lines=quoteLinesFor(types,{Doble:2},7,taxes,"ARS","USD",fx);assert.equal(quoteLineTotal(lines),1270.5);assert.equal(lines[0].metadata.fx_rate,1400);assert.ok(Math.abs(lines[0].metadata.nightly_rate*7*2*1.21-1270.5)<.00001);assert.equal(quoteLineTotal(quoteLinesFor([{name:"A",freeRooms:[{quoteRate:100}]}],{A:1},1,{enabled:false},"USD","ARS",fx)),140000);assert.equal(conversionRate("ARS","USD",null),null);assert.throws(()=>quoteLinesFor(types,{Doble:1},1,taxes,"ARS","USD",null));assert.equal(quoteFx({pricing:{fx_mode:"manual",manual_usd_ars:1400}}).manualRate,1400)})
test("WhatsApp desktop opens actual chat with encoded message, no guessing local recipients",()=>{assert.equal(normalizeQuoteWhatsApp("+54 9 11 1234 5678"),"5491112345678");assert.equal(normalizeQuoteWhatsApp("005491112345678"),"5491112345678");assert.equal(normalizeQuoteWhatsApp("011 15 1234 5678"),"");assert.equal(quoteWhatsAppLink("011 1234 5678","QA"),null);const u=new URL(quoteWhatsAppLink("+54 9 11 1234 5678","Hola & más\nUSD 20",{desktop:true}));assert.equal(u.hostname,"web.whatsapp.com");assert.equal(u.searchParams.get("phone"),"5491112345678");assert.equal(u.searchParams.get("text"),"Hola & más\nUSD 20");assert.equal(new URL(quoteWhatsAppLink("","QA",{desktop:true})).searchParams.get("text"),"QA")})

import{quoteWhatsAppDraft,quoteWhatsAppRecipient}from"../app/pms-next/features/quotes/quoteLifecycle.mjs"
test("optional direct recipient: Argentine prefix and unambiguous Buenos Aires formats",()=>{
 assert.deepEqual(quoteWhatsAppDraft("01112345678"),{mode:"ar",number:"1112345678"})
 assert.deepEqual(quoteWhatsAppDraft("011 15 1234 5678"),{mode:"ar",number:"1112345678"})
 assert.equal(quoteWhatsAppRecipient("ar","11 1234 5678"),"5491112345678")
 assert.equal(quoteWhatsAppRecipient("ar","03511234567"),"5493511234567")
 assert.equal(quoteWhatsAppRecipient("ar","1234"),"")
 assert.equal(quoteWhatsAppRecipient("ar","+1 2025550123"),"")
 assert.equal(quoteWhatsAppDraft("+1 2025550123").mode,"international")
 assert.equal(quoteWhatsAppRecipient("international","+1 2025550123"),"12025550123")
 assert.equal(quoteWhatsAppDraft("12345678").number,"")
 assert.equal(new URL(quoteWhatsAppLink("","QA",{desktop:true})).searchParams.has("phone"),false)
})

import{quotePhoneValue,quotePhonePrefix}from"../app/pms-next/features/quotes/quotePhone.mjs"
test("quote contact stores ready-to-share international mobile without duplicate prefix",()=>{
 assert.equal(quotePhonePrefix("ar"),"+54 9")
 for(const number of ["11 1234 5678","01112345678","011 15 1234 5678","+54 9 11 1234 5678","005491112345678","+54 11 1234 5678"])assert.equal(quotePhoneValue("ar",number),"+5491112345678")
 assert.equal(quotePhoneValue("ar","351 1234567"),"+5493511234567")
 assert.equal(quotePhoneValue("ar","12345678"),"")
 assert.equal(quotePhoneValue("ar","+1 2025550123"),"")
 assert.equal(quotePhoneValue("uy","99123456"),"+59899123456")
 assert.equal(quotePhoneValue("us","2025550123"),"+12025550123")
 assert.equal(quotePhoneValue("other","2012345678","20"),"+202012345678")
 assert.equal(quotePhoneValue("other","2012345678","bad"),"")
 assert.equal(quotePhoneValue("ar",""),"")
})
