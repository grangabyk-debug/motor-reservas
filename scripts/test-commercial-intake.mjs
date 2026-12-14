import test from"node:test";import assert from"node:assert/strict";import{readFileSync}from"node:fs";import{requestIntent,calendarDays,calendarLimits,shiftMonth,leadIntent}from"../app/marketing/commercialIntake.mjs";import{validateRequest}from"../app/api/commercial-requests/validate.mjs";
test("calendar grid has Monday-first alignment and excludes weekends and too-soon days",()=>{const now=new Date("2026-12-13T17:00:00Z"),days=calendarDays("2026-12",now);assert.equal(days[0],null);assert.equal(days[1].day,"2026-12-01");assert.equal(days.find(x=>x?.day==="2026-12-14").enabled,false);assert.equal(days.find(x=>x?.day==="2026-12-15").enabled,true);assert.equal(days.find(x=>x?.day==="2026-12-19").enabled,false);assert.deepEqual(calendarLimits(now),{first:"2026-12",last:"2027-01"});assert.equal(shiftMonth("2026-12",1),"2027-01");assert.equal(calendarDays("2026-13",now).length,0)});
test("intake modes preserve legacy meeting routes and distinguish access and contact",()=>{assert.equal(requestIntent({}),"access");assert.equal(requestIntent({consultation:"1",interest:"gestion"}),"meeting");assert.equal(requestIntent({mode:"contacto"}),"contact");assert.equal(requestIntent({interest:"gestion"}),"contact");const v={owner_name:"QA",email:"qa@example.invalid",phone:"12345678",property_name:"QA",city:"QA",rooms:10,interest:"pms",consent:true};const access=validateRequest({...v,request_intent:"access"});assert.equal(leadIntent(access),"access");assert.equal(leadIntent(validateRequest({...v,request_intent:"contact"})),"contact");assert.equal(validateRequest({...v,request_intent:"meeting"}),null);assert.equal(validateRequest({...v,request_intent:"access",interest:"gestion"}),null)});
test("commercial form uses visible calendar and existing admin approval only",()=>{const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");const form=read("app/registro/SignupForm.jsx"),admin=read("app/pms-admin/nuevo/page.jsx"),server=read("app/api/platform/onboard-client/route.js");assert.match(form,/<CommercialCalendar/);assert.doesNotMatch(form,/type="date"/);assert.match(form,/request_intent:intent/);assert.match(form,/type="hidden" name="rooms"/);assert.match(admin,/Aprobar y habilitar PMS/);assert.match(admin,/window.confirm\("¿Aprobar esta solicitud/);assert.match(server,/hl_is_platform_admin/);assert.match(server,/inviteUserByEmail/);assert.match(server,/view=onboarding/);assert.match(server,/hl_platform_admin_onboard_property/)});

import{BUSINESS_TYPES,ORGANIZATIONS,CONTACT_ROLES,LANGUAGES,requestProfile}from"../app/marketing/demoDetails.mjs";
import{ADDONS}from"../app/marketing/planQuote.mjs";
import{notifyCommercialRequest}from"../app/api/commercial-requests/notify.mjs";
const demo={owner_name:"QA <script>",email:"qa@example.invalid",phone:"+54 911 55555555",property_name:"Hotel QA",city:"Córdoba",rooms:15,interest:"pms",consent:true,request_intent:"access",intake_version:2,business_type:BUSINESS_TYPES[0],organization:ORGANIZATIONS[1],contact_role:CONTACT_ROLES[0],country:"AR",language:LANGUAGES[0],place_id:"ChIJ_Example",from_builder:true,quote_extras:ADDONS.map(a=>a.id)};
test("demo keeps existing lead permissions and all new fields with the full quote",()=>{
 const result=validateRequest(demo);assert.ok(result);assert.equal(leadIntent(result),"access");assert.equal(result.rooms,15);assert.ok(result.notes.length<=1000);assert.ok(ADDONS.every(a=>result.notes.includes(a.name)));
 const profile=requestProfile(result.notes);assert.equal(profile.business,"Hotel");assert.equal(profile.organization,ORGANIZATIONS[1]);assert.match(profile.country,/Argentina/);assert.equal(profile.role,CONTACT_ROLES[0]);assert.equal(profile.language,"Español");assert.equal(profile.placeId,"ChIJ_Example");
 for(const patch of [{country:"ZZ"},{contact_role:"admin"},{organization:""},{business_type:""},{language:""},{place_id:"https://example.invalid"},{consent:false}])assert.equal(validateRequest({...demo,...patch}),null);
 assert.equal(requestProfile(validateRequest({...demo,place_id:""}).notes).placeId,undefined);
});
test("commercial notification uses only fixed templates and recipients after registration",async()=>{
 const calls=[],data=validateRequest(demo),env={RESEND_API_KEY:"fake",HOTEL_EMAIL_FROM:"Habitación Llena <demo@example.invalid>",HOTEL_SUPPORT_EMAIL:"admin@example.invalid"};
 const response=await notifyCommercialRequest({id:"mock-request-id",data,env,fetcher:async(url,opts)=>{calls.push({url,opts});return {ok:true}}});
 assert.deepEqual(response,{confirmation:"accepted",admin:"accepted"});assert.equal(calls.length,2);
 const messages=calls.map(x=>JSON.parse(x.opts.body));assert.deepEqual(messages.map(x=>x.to[0]),[data.email,env.HOTEL_SUPPORT_EMAIL]);
 assert.match(messages[0].text,/Recibimos tu solicitud/);assert.match(messages[1].text,/Cargo:/);assert.match(messages[1].text,/Organización:/);assert.ok(!messages[1].html.includes("<script>"));assert.notEqual(calls[0].opts.headers["Idempotency-Key"],calls[1].opts.headers["Idempotency-Key"]);
 assert.deepEqual(await notifyCommercialRequest({id:"mock",data,env:{},fetcher:()=>{throw Error("must not send")}}),{confirmation:"unavailable",admin:"unavailable"});
 assert.equal((await notifyCommercialRequest({id:"mock",data,env,fetcher:async()=>({ok:false})})).confirmation,"unavailable")
});
test("three-step demo, public copy and shared legal footer",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const form=read("app/registro/SignupForm.jsx");for(const i of [1,2,3])assert.ok(form.includes('data-step="'+i+'"'));
 assert.ok(form.includes("intake_version:2"));assert.ok(form.includes("<PlaceLookup"));assert.ok(form.includes("confirmation_status"));
 assert.ok(read("app/registro/PlaceLookup.jsx").includes("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY"));
 for(const p of ["app/marketing/CommercialLaunch.jsx","app/marketing/PlanBuilder.jsx","app/marketing/commercialFaq.mjs","app/pms-next/features/settings/SubscriptionPanel.jsx"]){assert.doesNotMatch(read(p),/14 días de prueba|LAUNCH_PLAN\.trialDays\} días de prueba/)}
 for(const p of ["app/marketing/CommercialLaunch.jsx","app/precios/page.jsx","app/impulso-hotelero/page.jsx","app/registro/SignupForm.jsx"])assert.ok(read(p).includes("<MarketingFooter"),p);
 const footer=read("app/marketing/MarketingFooter.jsx");for(const href of ["/terminos","/privacidad","/cookies","/seguridad","/accesibilidad","/mapa-del-sitio"])assert.ok(footer.includes('href="'+href+'"'));
 const route=read("app/api/commercial-requests/route.js");assert.ok(route.indexOf('.insert({...data,abuse_key})')<route.indexOf('await notifyCommercialRequest'));assert.ok(route.includes("!error&&created?.id"));
});
