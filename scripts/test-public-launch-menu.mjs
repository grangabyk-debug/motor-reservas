import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import * as menu from "../app/pms-next/core/publicLaunchMenu.mjs";
import {resolveCommercial} from "../app/pms-next/core/releaseProfile.mjs";
const src=await readFile(new URL("../app/pms-next/core/navigation.js",import.meta.url),"utf8");
const helper=await readFile(new URL("../app/pms-next/core/publicLaunchMenu.mjs",import.meta.url),"utf8");
const nav=await import("data:text/javascript;base64,"+Buffer.from(src.replace('./publicLaunchMenu.mjs','data:text/javascript;base64,'+Buffer.from(helper).toString('base64'))).toString("base64"));
const base=["core_pms","finance","housekeeping","maintenance","purchasing","groups"];
const extras=["booking_engine","channel_manager","arca","ai","revenue","guest_crm","intelligence","website_booking"];
const snapshot=(enabled,subscription=null)=>({subscription,resolved_modules:Object.fromEntries([...base,...extras].map(m=>[m,enabled.includes(m)])),entitlements:enabled.map(feature_code=>({feature_code,enabled:true}))});
const flag=s=>({__modules:resolveCommercial(s).modules,guest_requests:true});
test("Durazno legacy wildcard does not grant extras; preserves exact basic menu",()=>{const f=flag({...snapshot([...base,...extras]),entitlements:[]});const allowed=nav.getAllowedViews("owner",f);assert.deepEqual(new Set(allowed),new Set(menu.PUBLIC_LAUNCH_VIEWS));assert.equal(menu.publicMenuGroups(allowed).flatMap(g=>g.items).length,16);assert.equal(nav.canOpenView("owner","channelmanager",f),false)});
test("Aurora sees all mapped workspaces with explicit grants",()=>{const f=flag(snapshot([...base,...extras],{plan_code:"base",status:"active"}));const allowed=nav.getAllowedViews("owner",f);assert.equal(allowed.length,nav.ALL_VIEWS.length-1);assert.equal(nav.canOpenView("owner","integrationapi",f),false);assert.equal(menu.publicMenuGroups(allowed).flatMap(g=>g.items).length,18);assert.ok(menu.publicMenuGroups(allowed).flatMap(g=>g.items).some(i=>i.id==="channelmanager"));assert.equal(nav.canOpenView("housekeeping","channelmanager",f),false)});
test("every combination of base and optional module grants preserves base and respects roles",()=>{for(let i=0;i<(1<<extras.length);i++){const enabled=[...base,...extras.filter((_,j)=>i&(1<<j))];const f=flag(snapshot(enabled,{plan_code:"base",status:"active"}));for(const role of Object.keys(nav.ROLE_VIEWS)){const allowed=nav.getAllowedViews(role,f);const expected=nav.ROLE_VIEWS[role].filter(id=>id!=="integrationapi"&&enabled.includes(nav.VIEW_MODULES[id])&&(id!=="integrationpayments"||enabled.includes("finance")));assert.deepEqual(new Set(allowed),new Set(expected));for(const item of menu.publicMenuGroups(allowed).flatMap(g=>g.items))assert.ok(allowed.includes(menu.menuDestination(item.id,allowed)));}assert.ok(menu.PUBLIC_LAUNCH_VIEWS.every(id=>nav.canOpenView("owner",id,f)));}});
test("expired subscription, missing snapshot, and custom roles never bypass entitlements",()=>{assert.equal(nav.getAllowedViews("owner",{}).length,0);const f=flag(snapshot([...base,...extras],{plan_code:"base",status:"trialing",trial_ends_at:"2000-01-01"}));assert.equal(nav.getAllowedViews("owner",f).length,0);assert.equal(nav.canOpenView("reception","channelmanager",flag(snapshot(base)),{reception:["channelmanager","reservations"]}),false);assert.equal(menu.publicNotificationAllowed({target:"maintenance"},menu.PUBLIC_LAUNCH_VIEWS),true);assert.equal(menu.publicNotificationAllowed({target:"reservation"},menu.PUBLIC_LAUNCH_VIEWS),true)});

test("related tabs preserve per-hotel access and every enabled child has a reachable parent",()=>{for(let i=0;i<(1<<extras.length);i++){const enabled=[...base,...extras.filter((_,j)=>i&(1<<j))],f=flag(snapshot(enabled,{plan_code:"base",status:"active"}));for(const role of Object.keys(nav.ROLE_VIEWS)){const allowed=nav.getAllowedViews(role,f),items=menu.publicMenuGroups(allowed).flatMap(g=>g.items);for(const id of allowed){const parent=menu.PUBLIC_LAUNCH_ALIASES[id]||id;assert.ok(items.some(item=>item.id===parent),role+":"+id);assert.ok(menu.relatedViewItems(id,allowed).every(([child])=>allowed.includes(child)));}}}});

// Explicit one-add-on profiles: fail if any Base view disappears or an unrelated view opens.
test("each add-on by itself preserves all base workspaces for new and legacy hotels",()=>{for(const subscription of [null,{plan_code:"base",status:"active"}])for(const addon of extras){const f=flag({...snapshot([...base,addon],subscription),entitlements:[{feature_code:addon,enabled:true}]});const allowed=nav.getAllowedViews("owner",f);assert.ok(menu.PUBLIC_LAUNCH_VIEWS.every(id=>allowed.includes(id)),addon);for(const id of allowed)assert.ok([...base,addon].includes(nav.VIEW_MODULES[id]),addon+":"+id);for(const item of menu.publicMenuGroups(allowed).flatMap(g=>g.items))assert.ok(allowed.includes(menu.menuDestination(item.id,allowed)));}});

import {DEFAULT_PREFS,DEFAULT_TAXES,DEFAULT_BOOKING,propertyDefaults,bookingDefaults} from "../app/pms-next/core/productDefaults.mjs";
test("tenant-independent starter settings never overwrite explicit hotel values",()=>{const a=propertyDefaults(),b=propertyDefaults({preferences:{checkin_time:"14:00"},taxes:{enabled:false},branding:{logo:"hotel"}});assert.equal(a.preferences.checkin_time,"15:00");assert.equal(b.preferences.checkin_time,"14:00");assert.equal(b.preferences.checkout_time,DEFAULT_PREFS.checkout_time);assert.equal(b.taxes.enabled,false);assert.equal(a.taxes.vat_rate,DEFAULT_TAXES.vat_rate);assert.deepEqual(b.branding,{logo:"hotel"});assert.equal(bookingDefaults("Hotel A").max_advance_days,DEFAULT_BOOKING.max_advance_days);assert.equal(bookingDefaults("Hotel B",{max_advance_days:60}).max_advance_days,60);assert.notEqual(bookingDefaults("A").room_type_rules,bookingDefaults("B").room_type_rules)});
test("base tabs are identical with or without addons and every permission has a visible label",()=>{for(const view of menu.PUBLIC_LAUNCH_VIEWS){const a=menu.relatedViewSections(view,menu.PUBLIC_LAUNCH_VIEWS),b=menu.relatedViewSections(view,nav.ALL_VIEWS);assert.deepEqual(a.base,b.base,view);assert.ok(b.addons.every(([id])=>menu.isOptionalView(id)))}assert.deepEqual(menu.SETTINGS_TAB_ITEMS.map(x=>x[0]),menu.PUBLIC_SETTINGS_TABS);const ids=menu.basePermissionGroups().flatMap(g=>g.items);assert.equal(new Set(ids.map(x=>x.id)).size,ids.length);assert.deepEqual(new Set(ids.map(x=>x.id)),new Set(menu.PUBLIC_LAUNCH_VIEWS));assert.ok(ids.every(x=>x.label&&menu.isPublicLaunchView(x.id)))});

test("services catalog belongs to Core and remains accessible without upselling grant",()=>{const f=flag(snapshot(base,{plan_code:"base",status:"active"}));assert.ok(menu.isPublicLaunchView("services"));assert.equal(menu.isOptionalView("services"),false);assert.ok(nav.canOpenView("owner","services",f));assert.ok(nav.canOpenView("reception","services",f));assert.equal(nav.canOpenView("housekeeping","services",f),false);assert.ok(menu.relatedViewSections("settings",menu.PUBLIC_LAUNCH_VIEWS).base.some(([id])=>id==="services"));})

test("web y motor independientes, visibilidad reversible y sin ampliación de permisos",()=>{
 for(const [feature,id,other] of [["booking_engine","directbooking","website"],["website_booking","website","directbooking"]]){
  const flags=flag(snapshot([...base,feature],{plan_code:"base",status:"active"}));
  const allowed=nav.getAllowedViews("owner",flags);
  assert.ok(allowed.includes(id)&&!allowed.includes(other));
  assert.equal(menu.menuDestination("directbooking",allowed),id);
  const reduced=nav.getAllowedViews("owner",{...flags,__hiddenAreas:["inventory","groups","maintenance","reservations"]});
  assert.deepEqual(reduced,allowed.filter(v=>!["inventory","groups","maintenance"].includes(v)));
 }
});
test("Starter includes the directory and retired grants cannot unlock a product",()=>{
 const f=flag(snapshot(base))
 assert.equal(nav.canOpenView("owner","integrations",f),true)
 assert.equal(nav.canOpenView("reception","integrations",f),false)
 for(const code of ["keys_access","automations"]){
  const stale=snapshot(base)
  stale.resolved_modules[code]=true
  stale.entitlements.push({feature_code:code,enabled:true})
  assert.equal(flag(stale).__modules[code],false)
 }
})

import {reviewStats,filterReviews} from "../app/pms-next/features/growth/reviews.mjs"
test("CRM reputation keeps negative reviews visible and includes resolved reviews in the mean",()=>{
 const rows=[{score:2,status:"resolved"},{score:5,status:"new"}]
 assert.deepEqual(reviewStats(rows),{pending:1,score:"3,5"})
 assert.deepEqual(filterReviews(rows,"low"),[rows[0]])
 assert.deepEqual(filterReviews(rows,"new"),[rows[1]])
 assert.equal(reviewStats([]).score,"—")
})
test("Starter can change property, but CRM, reporting and OlivIA Pro require separate grants",()=>{
 const views=enabled=>nav.getAllowedViews("owner",flag(snapshot([...base,...enabled])))
 assert.ok(views([]).includes("portfolio"))
 for(const [code,view] of [["ai","integrationmessages"],["intelligence","intelligence"],["guest_crm","growth"]]){
  assert.equal(views([]).includes(view),false)
  assert.equal(views([code]).includes(view),true)
 }
})

test("Web y Motor exigen Starter vigente incluso con permisos adicionales anteriores",()=>{
 for (const subscription of [null,{plan_code:"base",status:"cancelled"},{plan_code:"otro",status:"active"}]){
  const enabled=flag(snapshot([...base,...extras],subscription)).__modules
  assert.equal(enabled.booking_engine,false)
  assert.equal(enabled.website_booking,false)
 }
 const noCore=flag(snapshot(extras,{plan_code:"base",status:"active"})).__modules
 assert.equal(noCore.booking_engine,false)
 assert.equal(noCore.website_booking,false)
})
