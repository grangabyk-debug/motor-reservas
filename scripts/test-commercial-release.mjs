import test from "node:test";
import assert from "node:assert/strict";
import {LAUNCH_PLAN,LAUNCH_VIEWS,LAUNCH_FINANCE_TABS,resolveCommercial,moduleAllowed,launchSubscriptionActive} from "../app/pms-next/core/releaseProfile.mjs";
import {getAllowedViews,canOpenView,ALL_VIEWS,VIEW_MODULES,getLaunchNavGroups} from "../app/pms-next/core/navigation.js";
import {validateReleaseEnv,PROD_HOST} from "./release-environment.mjs";

const all=Object.fromEntries([...new Set([...Object.values(VIEW_MODULES),"ai","groups"])].map(k=>[k,true]));
const snap=(sub,modules=all)=>({subscription:sub,resolved_modules:modules});
const launch={plan_code:"base",status:"active"};
const trial={plan_code:"base",status:"trialing",trial_ends_at:"2099-01-01T00:00:00Z"};
function flags(snapshot){const access=resolveCommercial(snapshot);return access?{__commercialReady:true,__launchProfile:access.launch,__modules:access.modules,guest_requests:!access.launch}:{__commercialReady:false,__modules:{}}}
test("plan initial tiene tres módulos y 15 habitaciones",()=>{assert.deepEqual(LAUNCH_PLAN.modules,["core_pms","finance","housekeeping"]);assert.equal(LAUNCH_PLAN.roomLimit,15);assert.equal(LAUNCH_PLAN.trialDays,14)});
test("prueba nunca habilita módulos futuros",()=>{for(const code of ["ai","groups","channel_manager","website_booking","automations","guest_crm"])assert.equal(moduleAllowed(snap(trial),code),false);assert.equal(moduleAllowed(snap(trial),"finance"),true)});
test("plan activo no muestra funcionalidades futuras",()=>{const owner=getAllowedViews("owner",flags(snap(launch)));assert.deepEqual(new Set(owner),new Set(LAUNCH_VIEWS));assert.equal(canOpenView("owner","channelmanager",flags(snap(launch))),false)});
test("recepción no hereda privilegios del propietario",()=>{const receptionist=getAllowedViews("reception",flags(snap(launch)));assert.ok(receptionist.includes("planning"));assert.ok(!receptionist.includes("staff"));assert.ok(!receptionist.includes("settings"));assert.ok(!receptionist.includes("channelmanager"))});
test("housekeeping no ve caja",()=>{assert.ok(canOpenView("housekeeping","housekeeping",flags(snap(launch))));assert.ok(!canOpenView("housekeeping","finance",flags(snap(launch))))});
test("permisos faltantes o error no abren navegación",()=>{for(const x of [null,{}, {error:"forbidden"},{resolved_modules:[]}])assert.deepEqual(getAllowedViews("owner",flags(x)),[]);assert.deepEqual(getAllowedViews("owner"),[])});
test("denegación del servidor prevalece sobre plan",()=>{assert.equal(moduleAllowed(snap(launch,{...all,finance:false}),"finance"),false);assert.equal(canOpenView("owner","finance",flags(snap(launch,{...all,finance:false}))),false)});
test("roles personalizados no amplían el paquete",()=>{assert.equal(canOpenView("reception","channelmanager",flags(snap(launch)),{reception:["channelmanager"]}),false)});
test("suscripción vencida, cancelada o desconocida no permite operaciones",()=>{for(const sub of [{...trial,trial_ends_at:"2000-01-01T00:00:00Z"},{...trial,trial_ends_at:null},{...launch,status:"canceled"},{...launch,status:"inactive"},{...launch,status:"past_due"},{...launch,status:"unknown"}])assert.equal(moduleAllowed(snap(sub),"core_pms"),false)});
test("período de gracia explícito",()=>{assert.equal(launchSubscriptionActive({status:"grace",grace_ends_at:"2099-01-01T00:00:00Z"}),true);assert.equal(launchSubscriptionActive({status:"grace",grace_ends_at:null}),false)});
test("compatibilidad sin plan conserva desarrollo previo si servidor autoriza",()=>{assert.equal(canOpenView("owner","channelmanager",flags(snap(null))),true);assert.equal(moduleAllowed(snap(null),"ai"),true)});
test("caja inicial conserva operaciones básicas",()=>{assert.deepEqual(LAUNCH_FINANCE_TABS,["cash","dashboard","payments","expenses"])});
test("producción solo main y host oficial",()=>{assert.equal(validateReleaseEnv({VERCEL_ENV:"production",VERCEL_GIT_COMMIT_REF:"main",NEXT_PUBLIC_SUPABASE_URL:"https://"+PROD_HOST}),null);assert.ok(validateReleaseEnv({VERCEL_ENV:"production",VERCEL_GIT_COMMIT_REF:"release/1.0",NEXT_PUBLIC_SUPABASE_URL:"https://"+PROD_HOST}))});
test("preview no puede usar base real",()=>{assert.ok(validateReleaseEnv({VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://"+PROD_HOST,HL_TEST_SUPABASE_HOST:PROD_HOST}))});
test("preview solo admite host de pruebas explícito",()=>{assert.ok(validateReleaseEnv({VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://example.test"}));assert.equal(validateReleaseEnv({VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://example.test",HL_TEST_SUPABASE_HOST:"example.test"}),null)});
test("configuración sin URL se bloquea",()=>{assert.ok(validateReleaseEnv({}));assert.ok(validateReleaseEnv({NEXT_PUBLIC_SUPABASE_URL:"malformed"}))});

import {safePmsNext} from "../lib/safePmsNext.mjs";
test("login conserva rutas internas del PMS y administrador",()=>{assert.equal(safePmsNext("/pms-next?view=planning"),"/pms-next?view=planning");assert.equal(safePmsNext("/pms-admin"),"/pms-admin")});
test("login rechaza redirecciones externas y rutas no autorizadas",()=>{for(const value of ["//evil.invalid","/\\evil.invalid","https://evil.invalid","/api/assistant","/pms-next/other","/pms-next%2f..%2fapi","/\t/evil.invalid","/pms-admin\n",null])assert.equal(safePmsNext(value),"/pms-next")});
test("recuperación usa fallback vacío y conserva deep link de alta",()=>{assert.equal(safePmsNext("//evil.invalid",""),"");assert.equal(safePmsNext("/pms-next?view=onboarding",""),"/pms-next?view=onboarding")});

import {getPublicLaunchConfig} from "../app/marketing/launchConfig.mjs";
test("publicación comercial permanece cerrada por defecto",()=>{assert.equal(getPublicLaunchConfig({}),null);assert.equal(getPublicLaunchConfig({HL_SALES_EMAIL:"sales@qa-build.invalid"}),null)});
test("publicación comercial exige contacto válido y autorización explícita",()=>{assert.equal(getPublicLaunchConfig({HL_PUBLIC_LAUNCH_ENABLED:"1"}),null);assert.equal(getPublicLaunchConfig({HL_PUBLIC_LAUNCH_ENABLED:"1",HL_SALES_EMAIL:"sales@qa-build.invalid\r\nBCC:bad@evil.invalid"}),null);assert.deepEqual(getPublicLaunchConfig({HL_PUBLIC_LAUNCH_ENABLED:"1",HL_SALES_EMAIL:"sales@qa-build.invalid"}),{email:"sales@qa-build.invalid"})});

import {balanceReadKey,normalizeReadIds,loadReadRows} from "../app/pms-next/components/system/notificationReadState.js";
import {buildReservationAlerts,RESERVATION_ALERT_START} from "../app/pms-next/components/system/notificationReservationAlerts.js";
import {normalizeSound} from "../app/pms-next/components/system/notificationSound.js";
test("lecturas de saldo sobreviven cambio de día sin ocultar salida crítica",()=>{const reads=normalizeReadIds(["balance-42-2026-12-06"]);assert.ok(reads.has(balanceReadKey(42,"2026-12-07",false)));assert.ok(!reads.has(balanceReadKey(42,"2026-12-07",true)))});
test("lecturas paginadas no pierden acuses después de 500 filas",async()=>{const source=Array.from({length:1001},(_,id)=>({id}));const result=await loadReadRows(()=>({range:async(a,b)=>({data:source.slice(a,b+1),error:null})}));assert.deepEqual(result.data,source)});
test("error de paginación no se interpreta como lectura vacía",async()=>{const err={message:"denied"};assert.deepEqual(await loadReadRows(()=>({range:async()=>({error:err})})),{data:null,error:err})});
test("reservas nuevas reales deduplican OTA y respetan lecturas",()=>{const row={id:42,created_at:RESERVATION_ALERT_START},old={id:41,created_at:"2026-01-01T00:00:00Z"},ota=[{id:1,event_type:"booking_new",reservation_id:42},{id:2,event_type:"booking_new",reservation_id:42}];const result=buildReservationAlerts([old,row],ota,new Set(["reservation-new-42"]),new Set());assert.equal(result.items.length,1);assert.equal(result.items[0].read,true);assert.equal(result.items[0].priority,"critical");assert.equal(result.covered.size,2)});
test("sonido por defecto recepción y recordatorio configurable",()=>{assert.deepEqual(normalizeSound(),{enabled:true,tone:"reception",minutes:3});assert.deepEqual(normalizeSound({enabled:false,tone:"classic",minutes:5}),{enabled:false,tone:"classic",minutes:5})});

import{QA_DISABLED,QA_DISABLED_KEYS,qaPathAllowed}from"../lib/internalQa.mjs";
const sharedQa={VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"release/1.0",NEXT_PUBLIC_HL_INTERNAL_QA:"1",HL_PUBLIC_LAUNCH_ENABLED:"0",NEXT_PUBLIC_SUPABASE_URL:"https://"+PROD_HOST,...Object.fromEntries(QA_DISABLED_KEYS.map(key=>[key,QA_DISABLED]))};
test("QA compartido retirado incluso en el preview anteriormente autorizado",()=>{assert.ok(validateReleaseEnv(sharedQa));for(const patch of [{VERCEL_ENV:"production"},{VERCEL_GIT_COMMIT_REF:"main"},{NEXT_PUBLIC_HL_INTERNAL_QA:"0"},{HL_PUBLIC_LAUNCH_ENABLED:"1"},{SUPABASE_SECRET_KEY:"not-disabled"},{CHANNEX_API_KEY:"not-disabled"},{RESEND_API_KEY:"not-disabled"}])assert.ok(validateReleaseEnv({...sharedQa,...patch}))});
test("QA interno bloquea API, administración, motor público y recuperación por correo",()=>{for(const p of ["/api/assistant","/api/hotel/support-notify","/api/platform/onboard-client","/api","/pms-admin","/book/demo","/reset-password","/hotel/demo"])assert.equal(qaPathAllowed(p),false);for(const p of ["/login","/pms-next","/_next/static/a.js","/images/logo.png"])assert.equal(qaPathAllowed(p),true)});

import{OTHER_COMMERCIAL_HOST}from"./release-environment.mjs";
test("ningún ambiente de prueba admite bases comerciales ni alias con punto final",()=>{for(const stage of ["local","development","preview"])for(const host of [PROD_HOST,OTHER_COMMERCIAL_HOST,PROD_HOST+"."])assert.ok(validateReleaseEnv({HL_ENVIRONMENT:stage,NEXT_PUBLIC_SUPABASE_URL:"https://"+host,HL_TEST_SUPABASE_HOST:host}))});
test("desarrollo local exige loopback o compilación ficticia",()=>{for(const host of ["localhost","127.0.0.1","[::1]","qa-build.invalid"])assert.equal(validateReleaseEnv({HL_ENVIRONMENT:"local",NEXT_PUBLIC_SUPABASE_URL:"http://"+host+":54321",HL_TEST_SUPABASE_HOST:host}),null);assert.ok(validateReleaseEnv({HL_ENVIRONMENT:"local",NEXT_PUBLIC_SUPABASE_URL:"https://unverified.supabase.co",HL_TEST_SUPABASE_HOST:"unverified.supabase.co"}))});
test("producción rechaza HTTP y URLs con credenciales",()=>{for(const url of ["http://"+PROD_HOST,"https://user:pass@"+PROD_HOST])assert.ok(validateReleaseEnv({VERCEL_ENV:"production",VERCEL_GIT_COMMIT_REF:"main",NEXT_PUBLIC_SUPABASE_URL:url}))});

test("alta comercial conserva la ruta al volver del login",()=>{assert.equal(safePmsNext("/pms-admin/nuevo"),"/pms-admin/nuevo");for(const x of ["/pms-admin/other","/pms-admin/nuevo/other","/pms-admin/nuevo%2Fother"])assert.equal(safePmsNext(x),"/pms-next");assert.equal(qaPathAllowed("/pms-admin/nuevo"),false)});

import {platformAdminAccess} from "../lib/platformAdminAccess.mjs";
test("panel privado no monta contenido sin usuario verificado y autorización explícita",async()=>{
  const client=(user,result)=>({auth:{getUser:async()=>({data:{user}})},rpc:async name=>{assert.equal(name,"hl_is_platform_admin");return result}});
  assert.equal(await platformAdminAccess(client(null,{data:true})),"login");
  assert.equal(await platformAdminAccess(client({id:"qa"},{data:true,error:null})),"allowed");
  for(const result of [{data:false},{data:"true"},{data:null},{data:true,error:{message:"denied"}}])assert.equal(await platformAdminAccess(client({id:"qa"},result)),"denied");
  assert.equal(await platformAdminAccess({auth:{getUser:async()=>{throw Error("unavailable")}}}),"denied");
  let called=false;assert.equal(await platformAdminAccess({auth:{getUser:async()=>({data:{user:null}})},rpc:async()=>{called=true}}),"login");assert.equal(called,false);
});

test("menú Base plano sin módulos futuros; perfil completo conserva navegación",()=>{const ids=getLaunchNavGroups(getAllowedViews("owner",flags(snap(launch)))).flatMap(g=>g.items.map(i=>i.id));assert.deepEqual(ids,["dashboard","planning","reservations","guests","finance","housekeeping","rates","reports","staff","settings","help","subscription"]);assert.ok(canOpenView("owner","channelmanager",flags(snap(null))));assert.ok(!getLaunchNavGroups(getAllowedViews("housekeeping",flags(snap(launch)))).flatMap(g=>g.items).some(i=>i.id==="finance"));});

import {platformLoginDestination} from "../lib/platformAdminAccess.mjs";
test("login abre administración sólo con autorización verificada y conserva enlaces explícitos",async()=>{const mock=(value,error=null)=>({auth:{getUser:async()=>({data:{user:{id:"qa"}}})},rpc:async()=>({data:value,error})});assert.equal(await platformLoginDestination(mock(true)),"/pms-admin");assert.equal(await platformLoginDestination(mock(false)),"/pms-next");assert.equal(await platformLoginDestination(mock("true")),"/pms-next");assert.equal(await platformLoginDestination(mock(true,Error("denied"))),"/pms-next");assert.equal(await platformLoginDestination(mock(true),"/pms-next?view=planning"),"/pms-next?view=planning");assert.equal(await platformLoginDestination(mock(true),"",true),"/pms-next");});
