import test from "node:test";import assert from "node:assert/strict";import{confirmPending,pendingEntries,discardWorkspace,changed}from "../app/pms-next/core/editState.mjs";test("cancel leaving preserves blank unsaved city and cache",()=>{const saved={name:"Hotel",city:"CABA"};let draft={...saved,city:""},discarded=false;const entries=new Map([["profile",{scope:"settings",dirty:changed(draft,saved),discard:()=>{draft=saved}}]]);assert.equal(confirmPending(entries,"settings",()=>false,()=>{discarded=true}),false);assert.equal(draft.city,"");assert.equal(discarded,false);assert.equal(entries.size,1)});test("confirmed discard restores required city and invalidates retained workspace",()=>{const saved={name:"Hotel",city:"CABA"};let draft={...saved,city:""},discarded=false;const entries=new Map([["profile",{scope:"settings",dirty:true,discard:()=>{draft=saved}}]]);assert.equal(confirmPending(entries,"settings",()=>true,()=>{discarded=true}),true);assert.equal(draft.city,"CABA");assert.equal(changed(draft,saved),false);assert.equal(entries.size,0);const cached=discardWorkspace(new Set(["settings","dashboard"]),"settings","dashboard",discarded);assert.equal(cached.has("settings"),false);assert.equal(discardWorkspace(cached,"dashboard","settings",false).has("settings"),true)});test("clean views stay cached and other scopes are not discarded",()=>{let called=0;const entries=new Map([["x",{scope:"guests",dirty:true,discard:()=>called++}],["y",{scope:"settings",dirty:false}]]);assert.equal(confirmPending(entries,"settings",()=>{throw Error("unexpected prompt")},()=>called++),true);assert.equal(called,0);assert.equal(pendingEntries(entries,"guests").length,1);assert.equal(discardWorkspace(new Set(["settings"]),"settings","dashboard",false).has("settings"),true)});test("planning discards its own and embedded reservation drafts",()=>{const entries=new Map([["x",{scope:"planning",dirty:true}],["y",{scope:"reservations",dirty:true}],["z",{scope:"settings",dirty:true}]]);assert.equal(pendingEntries(entries,"planning").length,2);assert.equal(confirmPending(entries,"planning",()=>true,()=>{}),true);assert.deepEqual([...entries.keys()],["z"])});
import{performSignOut}from"../app/pms-next/core/sessionExit.mjs";
test("cancelled sign out never calls auth or redirects",async()=>{assert.equal(await performSignOut({confirm:()=>false,signOut:()=>{throw Error("unexpected auth")},onSuccess:()=>{throw Error("unexpected redirect")}}),false)});
test("successful sign out waits for auth before clearing drafts and redirect",async()=>{const calls=[];assert.equal(await performSignOut({confirm:()=>{calls.push("confirm");return true},signOut:async()=>{calls.push("auth");return{error:null}},onSuccess:()=>calls.push("redirect")}),true);assert.deepEqual(calls,["confirm","auth","redirect"])});
test("failed sign out preserves drafts and does not redirect",async()=>{await assert.rejects(performSignOut({confirm:()=>true,signOut:async()=>({error:Error("network")}),onSuccess:()=>{throw Error("unexpected redirect")}}),/network/)});

import{sessionMenuPosition}from"../app/pms-next/components/shell/tooltipPosition.mjs";
test("compact session menu aligns with the sidebar edge and power row",()=>{assert.deepEqual(sessionMenuPosition({top:580,right:53,height:34},{width:168,height:46},1280,640,{compact:true,sidebarRight:72}),{left:80,top:574})});
test("expanded and mobile session menus align above trigger and remain in viewport",()=>{assert.deepEqual(sessionMenuPosition({top:580,right:220,height:34},{width:168,height:46},1280,640),{left:52,top:526});assert.deepEqual(sessionMenuPosition({top:35,right:45,height:44},{width:168,height:46},320,500,{mobile:true}),{left:8,top:8});assert.deepEqual(sessionMenuPosition({top:620,right:53,height:34},{width:168,height:46},320,640,{compact:true,sidebarRight:72}),{left:80,top:586})});

import{readFileSync}from"node:fs";
test("secondary navigation and recovery use shared PMS action styles",()=>{const root=new URL("../app/pms-next/",import.meta.url);for(const [path,label] of [["features/settings/PropertyRoomsManager.jsx","Ir a tarifas y disponibilidad"],["features/settings/SettingsWorkspace.jsx","Reintentar carga"],["features/onboarding/OnboardingWorkspace.jsx","Reintentar"],["features/onboarding/InitialRateSetup.jsx","Actualizar"]]){const source=readFileSync(new URL(path,root),"utf8");assert.ok(source.includes('import controls from"../../components/system/pmsAction.module.css"'));assert.ok(source.includes('className={controls.secondary}'));assert.ok(source.includes(label))}const css=readFileSync(new URL("components/system/pmsAction.module.css",root),"utf8");assert.ok(css.includes("background:var(--panelSolid)"));assert.ok(css.includes("font-family:inherit"));assert.ok(css.includes("focus-visible"))});

import{confirmPendingAsync}from "../app/pms-next/core/editState.mjs";
test("successful reservation creation removes its own pending registration before opening record",()=>{
 const registry=new Map([["new-reservation",{scope:"planning",dirty:true}],["other",{scope:"settings",dirty:true}]])
 registry.delete("new-reservation")
 assert.equal(confirmPending(registry,"planning",()=>{throw Error("unexpected prompt")},()=>{}),true)
 assert.equal(registry.has("other"),true)
 const source=readFileSync(new URL("../app/pms-next/features/planning/PlanningWorkspace.jsx",import.meta.url),"utf8")
 assert.match(source,/const clearReservationPending=usePendingChanges/)
 assert.match(source,/function clearDraft\(\)\{[^\n]*clearReservationPending\(\)/)
 assert.match(source,/created=await data\.createReservation\([^\n]*clearDraft\(\);setFormOpen\(false\);setDrawerStep\(0\);openReservationRecord/)
})
test("asynchronous confirmation cancels without deleting and confirms only the current draft",async()=>{
 let discards=0;const registry=new Map([["draft",{scope:"planning",dirty:true,discard:()=>discards++}]])
 assert.equal(await confirmPendingAsync(registry,"planning",async()=>false,()=>{}),false);assert.equal(registry.size,1)
 assert.equal(await confirmPendingAsync(registry,"planning",async()=>true,()=>{}),true);assert.equal(registry.size,0);assert.equal(discards,1)
})
test("a new draft registered while awaiting confirmation is not discarded",async()=>{
 const registry=new Map([["old",{scope:"planning",dirty:true}]])
 assert.equal(await confirmPendingAsync(registry,"planning",async()=>{registry.set("new",{scope:"planning",dirty:true});return true},()=>{}),false)
 assert.equal(registry.size,2)
})
test("async signout waits for user consent",async()=>{
 assert.equal(await performSignOut({confirm:async()=>false,signOut:()=>{throw Error("unexpected auth")},onSuccess:()=>{}}),false)
})

import{internalXPdf,internalXNumber,internalXText}from "../app/pms-next/features/reservations/internalDocumentPdf.mjs"
test("non-fiscal X PDF includes all lines and preserves the exact totals",()=>{
 const doc={number:1,issued_at:"2026-12-15T00:00:00Z",snapshot:{hotel:"Hotel de prueba",guest:"Huésped",reservation:"QA",arrival:"2026-12-15",departure:"2026-12-16",currency:"ARS",lines:Array.from({length:65},(_,i)=>({description:"Cargo "+(i+1),quantity:1,total:1000})),subtotal:65000,tax:0,total:65000,paid:30000,pending:35000,credit:0}}
 assert.equal(internalXNumber(doc),"X-000001");assert.ok(internalXText(doc).some(line=>line.includes("Cargo 65")));const pdf=Buffer.from(internalXPdf(doc)).toString("latin1");assert.match(pdf,/^%PDF-1.4/);assert.match(pdf,/NO VÁLIDO COMO FACTURA/);assert.match(pdf,/Cargo 65/);assert.match(pdf,/\/Count [2-9]/);assert.match(pdf,/SALDO PENDIENTE/)
 const xref=Number(pdf.match(/startxref\n(\d+)/)[1]);assert.equal(pdf.slice(xref,xref+4),"xref")
})

test("X and email dialogs use viewport top layer rather than a sticky record overlay",()=>{const root=new URL("../app/pms-next/",import.meta.url);const read=p=>readFileSync(new URL(p,root),"utf8");const component=read("components/system/PmsViewportDialog.jsx"),style=read("components/system/pmsViewportDialog.module.css");assert.match(component,/dialog\.showModal\(\)/);assert.match(component,/onCancel=/);assert.match(component,/if\(!busy\)onClose/);assert.match(style,/position:fixed;inset:0;margin:auto/);assert.match(style,/100dvh - 32px/);assert.match(style,/::backdrop/);for(const path of ["features/reservations/ReservationInternalDocuments.jsx","features/reservations/ReservationEmailDialog.jsx"])assert.match(read(path),/<PmsViewportDialog /);assert.doesNotMatch(read("features/reservations/internalDocuments.module.css"),/\.overlay\{/)});

test("private admin rail stays above PMS workspaces without intercepting background interactions",()=>{const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");const css=read("app/pms-admin/admin-glass.css"),host=read("app/pms-admin/PrivateAdminTools.jsx"),tools=read("app/pms-admin/AdminWorkTools.jsx");assert.match(host,/createPortal\([\s\S]*document\.body/);assert.match(host,/hl_is_internal_team/);assert.match(host,/if\(!verified\|\|\(userId&&verified!==userId\)\)return null/);assert.match(css,/\.hl-admin-tools-host\{position:fixed;inset:0;z-index:2147483000;pointer-events:none;isolation:isolate/);assert.match(css,/\.hl-admin-tools-host :is\(\.hl-admin-rail-shell,\.hl-admin-toolbox,\.hl-work-reminder\)\{pointer-events:auto\}/);assert.match(css,/\.hl-admin-tools-host \.hl-admin-rail-shell\{[^}]*z-index:3/);assert.match(css,/--private-blue:#2455e6/);assert.match(tools,/aria-expanded=\{expanded\}/);assert.match(tools,/hidden=\{!expanded\}/)});
