import test from "node:test";
import assert from "node:assert/strict";
import {LAUNCH_PLAN,LAUNCH_VIEWS,LAUNCH_FINANCE_TABS,resolveCommercial,moduleAllowed,launchSubscriptionActive} from "../app/pms-next/core/releaseProfile.mjs";
import {getAllowedViews,canOpenView,ALL_VIEWS,VIEW_MODULES} from "../app/pms-next/core/navigation.js";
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
