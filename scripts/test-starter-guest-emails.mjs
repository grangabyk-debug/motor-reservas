import test from "node:test";import assert from "node:assert/strict";import {normalizeGuestEmails,renderGuestEmail,nextEmailKinds,GUEST_EMAIL_TYPES} from "../app/pms-next/core/guestEmails.mjs";
const enabled={templates:Object.fromEntries(GUEST_EMAIL_TYPES.map(t=>[t.id,{enabled:true}]))},r={estado:"confirmada",email_huesped:"qa@example.invalid",created_at:"2026-12-10T12:00:00Z",fecha_entrada:"2026-12-11",canal_reserva:"Directa"};
test("all messages disabled by default",()=>assert.ok(Object.values(normalizeGuestEmails().templates).every(t=>!t.enabled)));
test("preview substitutes reservation details without sending",()=>{const p=renderGuestEmail("confirmation",enabled,{hotel:"Hotel Prueba",guest:"María",reservation:"HL-01",total:"ARS 140000"});assert.ok(p.subject.includes("Hotel Prueba"));assert.ok(p.text.includes("HL-01"));assert.ok(p.text.includes("ARS 140000"));assert.ok(!p.text.includes("{{"));});
test("only HTTPS review links accepted",()=>{assert.equal(normalizeGuestEmails({review_url:"javascript:alert(1)"}).review_url,"");assert.equal(normalizeGuestEmails({review_url:"https://example.com/review"}).review_url,"https://example.com/review");});
test("confirmed arrivals, canceled and no-show exclusions",()=>{const args={settings:enabled,today:"2026-12-10",activationDate:"2026-12-10"};assert.deepEqual(nextEmailKinds({...args,reservation:r}),["confirmation","arrival"]);for(const estado of ["cancelada","tentativa","pendiente","fusionada"])assert.deepEqual(nextEmailKinds({...args,reservation:{...r,estado}}),[]);assert.deepEqual(nextEmailKinds({...args,reservation:{...r,no_show:true}}),[]);});
test("no backfill and no duplicate web confirmation",()=>{const args={settings:enabled,today:"2026-12-10",activationDate:"2026-12-10"};assert.deepEqual(nextEmailKinds({...args,reservation:{...r,canal_reserva:"Motor web"}}),["arrival"]);assert.deepEqual(nextEmailKinds({...args,reservation:{...r,created_at:"2026-12-09T10:00:00Z",fecha_entrada:"2026-12-15"}}),[]);assert.deepEqual(nextEmailKinds({...args,activationDate:null,reservation:r}),[]);});
test("thank you only after actual checkout",()=>{const args={settings:enabled,today:"2026-12-11",activationDate:"2026-12-10"};assert.deepEqual(nextEmailKinds({...args,reservation:{...r,estado:"finalizada",checkout_real_at:"2026-12-10T10:00:00Z"}}),["thanks"]);assert.deepEqual(nextEmailKinds({...args,reservation:{...r,estado:"finalizada"}}),[]);});
import{hotelAlias,previewHotelIdentity,hotelLogoUrl}from"../lib/transactionalEmail/hotelIdentity.mjs"
import{makeReplyProof,readReplyProof,resolveHotelMail}from"../lib/transactionalEmail/hotelIdentityServer.mjs"
import{brandedTextEmail}from"../lib/transactionalEmail/brand.mjs"
const pid="11111111-1111-1111-1111-111111111111",other="22222222-2222-2222-2222-222222222222",u={id:other,email:"hotel@example.com",email_confirmed_at:"2026-12-13"},secret="test-only-secret",proof=makeReplyProof(secret,pid,u),identity={mode:"personal",label:"Hostería Azul",reply_to:u.email,proof,color:"#123456"}
test("unique addresses; no arbitrary shared-domain sender",()=>{assert.notEqual(hotelAlias(pid,"Hotel"),hotelAlias(other,"Hotel"));assert.match(hotelAlias(pid,"Hostería Azul"),/^hosteria-azul-[0-9a-f]{32}@mail\.habitacionllena\.com$/);assert.equal(previewHotelIdentity(pid,"Hotel",{mode:"shared"}).address,"notificaciones@mail.habitacionllena.com")})
test("reply proof tied to property and confirmed mailbox",()=>{assert.equal(readReplyProof(secret,pid,identity).email,u.email);assert.equal(readReplyProof(secret,other,identity),null);assert.equal(readReplyProof(secret,pid,{...identity,reply_to:"other@example.com"}),null);assert.throws(()=>makeReplyProof(secret,pid,{...u,email_confirmed_at:null}))})
test("both modes resolve only verified member; removed member rejected",async()=>{let allowed=true;const admin={auth:{admin:{getUserById:async()=>({data:{user:u}})}},from:(table)=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:table==="properties"?{owner_id:allowed?u.id:pid}:null}),eq:()=>({maybeSingle:async()=>({data:null})})})})})};const args={admin,secret,propertyId:pid,hotel:"Hotel",configuredFrom:"notificaciones@mail.habitacionllena.com",identity};assert.equal((await resolveHotelMail(args)).replyTo,u.email);assert.equal((await resolveHotelMail({...args,identity:{...identity,mode:"shared"}})).address,"notificaciones@mail.habitacionllena.com");allowed=false;await assert.rejects(()=>resolveHotelMail(args),/confirmación/)})
test("logo only from own published engine; color restricted and size fixed",()=>{const logo="/api/public/booking-media/"+pid+"/direct-logo_url-"+other+".png";assert.ok(hotelLogoUrl(pid,{property_id:pid,enabled:true,logo_url:logo}));assert.equal(hotelLogoUrl(other,{property_id:pid,enabled:true,logo_url:logo}),"");const html=brandedTextEmail("Hotel","Hola",{color:"#123456",logo:"https://evil.example/logo.png"});assert.match(html,/width="80" height="80"/);assert.match(html,/#123456/);assert.ok(!html.includes("evil.example"))})

import{resolveGuestContact,contactActions,withGuestContact,normalizeGuestContact}from"../lib/transactionalEmail/guestContact.mjs"
test("guest contact falls back to public booking contact; explicit settings win; verified reply is last fallback",()=>{
 const engine={contact_email:"booking@example.com",contact_phone:"+54 11 5555 5555"}
 const base={engine,city:"Buenos Aires",replyTo:"verified@example.com"}
 assert.equal(resolveGuestContact(base).email,"booking@example.com")
 assert.equal(resolveGuestContact({...base,engine:{}}).email,"verified@example.com")
 const c=resolveGuestContact({...base,settings:{guest_emails:{address:"Calle 123",contact:{email:"reservas@example.com",whatsapp:"+54 9 11 5555 5555"}}}})
 assert.equal(c.email,"reservas@example.com");assert.equal(c.phone,engine.contact_phone);assert.equal(c.address,"Calle 123");assert.equal(c.city,"Buenos Aires")
 assert.equal(contactActions(c)[0].href,"https://wa.me/5491155555555")
 assert.match(withGuestContact("Hola",c),/Dirección: Calle 123/)
 assert.equal(normalizeGuestEmails({contact:c}).contact.whatsapp,"+5491155555555")
})
test("invalid links and platform mail aliases excluded; phone is not assumed WhatsApp",()=>{
 const c=resolveGuestContact({settings:{guest_emails:{contact:{email:"notificaciones@mail.habitacionllena.com",phone:"javascript:alert(1)",whatsapp:"01112345678"},address:"<script>bad</script>"}}})
 assert.equal(c.email,"");assert.equal(c.phone,"");assert.equal(c.whatsapp,"");assert.deepEqual(contactActions(c),[])
 const html=brandedTextEmail("Hotel","Hola",{contact:c});assert.ok(!html.includes("<script>"));assert.match(html,/&lt;script&gt;/)
 assert.ok(!brandedTextEmail("Hotel","Hola").includes("Necesitás contactarnos"))
 assert.equal(contactActions(resolveGuestContact({engine:{contact_phone:"+54 11 5555 5555"}}))[0].href,"tel:+541155555555")
 assert.equal(normalizeGuestContact({email:"x@x.com?bcc=evil@example.com"}).email,"")
})
test("shared hotel email footer has safe buttons and text fallback",()=>{
 const c=resolveGuestContact({settings:{guest_emails:{contact:{email:"hotel@example.com",phone:"+54 11 5555 5555",whatsapp:"+54 9 11 5555 5555"},address:"Calle 1 & 2"}},city:"Córdoba"})
 const html=brandedTextEmail("Hotel","Hola",{contact:c})
 assert.match(html,/href="https:\/\/wa.me\/5491155555555"/);assert.match(html,/href="mailto:hotel%40example.com"/);assert.match(html,/href="tel:\+541155555555"/);assert.match(html,/Calle 1 &amp; 2/);assert.match(withGuestContact("Hola",c),/Email: hotel@example.com/)
})
