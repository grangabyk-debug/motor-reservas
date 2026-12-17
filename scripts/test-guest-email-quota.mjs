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

import{ADDONS,MODULE_GROUPS}from"../app/marketing/planQuote.mjs"
import{ADDON_DETAILS}from"../app/marketing/addonDetails.mjs"
const explorer=readFileSync(new URL("../app/pms-next/features/settings/AddonExplorer.jsx",import.meta.url),"utf8")
test("additional module prices use the canonical commercial catalog without promising sales",()=>{
 assert.equal(ADDONS.length,11)
 assert.equal(new Set(ADDONS.map(a=>a.id)).size,ADDONS.length)
 for(const a of ADDONS){assert.ok(Number.isSafeInteger(a.monthly)&&a.monthly>0);assert.ok(["En desarrollo","En validación"].includes(a.status))}
 assert.ok(subscription.includes("<AddonExplorer key={propertyId} modules={modules} onSupport={onSupport}/>"))
 assert.deepEqual(MODULE_GROUPS.flatMap(g=>g.ids).sort(),ADDONS.map(a=>a.id).sort())
 assert.deepEqual(Object.keys(ADDON_DETAILS).sort(),ADDONS.map(a=>a.id).sort())
 for(const d of Object.values(ADDON_DETAILS)){assert.equal(d.features.length,3);assert.ok(d.setup.length>10)}
 assert.ok(explorer.includes("formatMoney(a.monthly)"))
 assert.ok(explorer.includes("ARS / mes"))
 assert.ok(explorer.includes("showModal()"))
 assert.ok(explorer.includes("onSupport?.()"))
 assert.ok(explorer.includes("Consultar activación"))
 assert.ok(!explorer.includes("a.status"))
 assert.ok(!explorer.includes("Contratar módulo"))
 assert.ok(explorer.includes("No se realiza ningún cobro"))
 assert.ok(!ADDONS.some(a=>a.id==="upselling"))
})

const explorerCss=readFileSync(new URL("../app/pms-next/features/settings/addonExplorer.module.css",import.meta.url),"utf8")
const workspace=readFileSync(new URL("../app/pms-next/features/settings/SubscriptionWorkspace.jsx",import.meta.url),"utf8")
test("subscription uses shell heading only and keeps help outside the keyboard tablist",()=>{
 assert.ok(!subscription.includes("<h2>Mi suscripción</h2>"))
 assert.ok(!workspace.includes("<header"))
 assert.ok(subscription.includes('className={s.toolbarActions}'))
 assert.ok(subscription.includes('onClick={onSupport}'))
 assert.ok(subscription.includes('get("subscriptionTab")'))
 assert.ok(subscription.includes('TABS.some(([id])=>id===requested)'))
})
test("inverse surface overrides the shared heading tokens with AA contrast",()=>{
 const luminance=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0)
 const ratio=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05)
 const surface=explorerCss.match(/\.hero\{--text:(#[0-9a-f]{6});--muted:(#[0-9a-f]{6})/i)
 assert.ok(surface)
 for(const foreground of surface.slice(1))for(const background of ["#132238","#263d55"])assert.ok(ratio(foreground,background)>=4.5)
 assert.ok(explorerCss.includes(".hero h2{color:var(--text)"))
 assert.ok(explorer.includes('aria-label={"Información sobre "+a.name}'))
 assert.ok(!explorer.includes(">Más info</button>"))
})

const design=readFileSync(new URL("../app/pms-next/features/settings/SubscriptionDesign.jsx",import.meta.url),"utf8")
const icons=readFileSync(new URL("../app/pms-next/components/shell/PmsIcons.jsx",import.meta.url),"utf8")
const billingPanel=readFileSync(new URL("../app/pms-next/features/settings/CommercialBillingPanel.jsx",import.meta.url),"utf8")
test("subscription sections share commercial heroes and distinct summary icon",()=>{
 assert.ok(subscription.includes('["overview","Resumen","plan_summary"]'))
 assert.ok(icons.includes("plan_summary:"))
 assert.ok(icons.includes("grid:"))
 assert.ok(subscription.includes('title="Tu plan y tus servicios"'))
 assert.ok(subscription.includes('title="Abono de Habitación Llena"'))
 assert.ok(meter.includes('title="Correos a huéspedes"'))
 assert.ok(meter.includes("if(detailed)return"))
 assert.ok(design.includes("PlanMetric"))
 assert.ok(layout.includes(".sectionHero{--text:#f2f6fc;--muted:#dce5ef"))
 assert.ok(billingPanel.includes("Historial no disponible"))
 assert.ok(billingPanel.includes("onClick={start}"))
 assert.ok(billingPanel.includes('manage("cancel")'))
})

const starterVisual=readFileSync(new URL("../app/pms-next/pms-visual-system.module.css",import.meta.url),"utf8")
test("starter opt-in tabs share accessible selection and preserve navigation semantics",()=>{
 for(const file of ["LinkedWorkspace.jsx","features/settings/SettingsDirectory.jsx","features/settings/SubscriptionPanel.jsx","features/integrations/DirectBookingPanel.jsx","features/finance/FinanceWorkspace.jsx","features/finance/FinanceDashboard.jsx","features/rates/RatesWorkspace.jsx","features/support/SupportWorkspace.jsx","features/reports/ReportsWorkspace.jsx","features/housekeeping/HousekeepingWorkspace.jsx","features/staff/StaffWorkspace.jsx","features/audit/AuditWorkspace.jsx"]){
  const content=readFileSync(new URL("../app/pms-next/"+file,import.meta.url),"utf8")
  assert.ok(content.includes("data-hl-tabs"),file)
  assert.ok(/aria-(pressed|selected|current)/.test(content),file)
 }
 const directory=readFileSync(new URL("../app/pms-next/features/settings/SettingsDirectory.jsx",import.meta.url),"utf8"),settings=readFileSync(new URL("../app/pms-next/features/settings/SettingsWorkspace.jsx",import.meta.url),"utf8");assert.match(directory,/aria-current=/);assert.match(settings,/<SettingsDirectory/);assert.match(settings,/confirmLeaveAsync\("settings"/);
 assert.ok(starterVisual.includes("[data-hl-tabs]"))
 assert.ok(starterVisual.includes("[aria-pressed=true],[aria-selected=true],[aria-current=page]"))
 const finance=readFileSync(new URL("../app/pms-next/features/finance/FinanceDashboard.jsx",import.meta.url),"utf8")
 assert.ok(!finance.includes("s.glowChart"),"decorative bars must not resemble actual financial series")
})

test("nested Starter controls use the shared tab style without changing actions",()=>{
 for(const file of ["features/settings/PropertyRoomsManager.jsx","features/settings/CancellationPoliciesSettings.jsx","features/settings/RolePermissionsPanel.jsx","features/finance/ExpensesPanel.jsx","features/finance/DailyCashWorkspaceMultiCurrency.jsx","features/reservations/ReservationList.jsx","features/services/ServicesWorkspace.jsx"]){
  const content=readFileSync(new URL("../app/pms-next/"+file,import.meta.url),"utf8")
  assert.ok(content.includes("data-hl-tabs"),file)
  assert.ok(content.includes("aria-pressed"),file)
 }
 const expense=readFileSync(new URL("../app/pms-next/features/finance/ExpensesPanel.jsx",import.meta.url),"utf8")
 assert.ok(expense.includes('className={s.secondaryAction} onClick={()=>setMode("recurring")}'))
})

test("workspace hierarchy groups navigation, actions and filters without changing subscription",()=>{
 const read=file=>readFileSync(new URL("../app/pms-next/"+file,import.meta.url),"utf8")
 assert.match(read("PmsNextApp.jsx"),/<LinkedWorkspace view=\{id\}/)
 const shell=read("LinkedWorkspace.jsx"),finance=read("features/finance/FinanceWorkspace.jsx"),dashboard=read("features/finance/FinanceDashboard.jsx"),reports=read("features/reports/ReportsWorkspace.jsx"),staff=read("features/staff/StaffWorkspace.jsx")
 assert.ok(shell.includes('className={s.relatedNav} data-hl-tabs="section"'))
 assert.ok(finance.includes('navigation={navigation}'))
 assert.ok(dashboard.includes('data-hl-bar>{navigation}'))
 assert.ok(dashboard.includes('if(loading)return <div className={s.financeBody}>{controls}'))
 assert.match(reports,/<header data-compact-controls data-hl-bar[^\n]+Tipos de informe[^\n]+Envíos automáticos/)
 assert.ok(staff.includes('data-hl-tabs="section"'))
 assert.ok(staff.includes('onClick={sendInvite} data-hl-primary'))
 for(const file of ["features/reservations/ReservationList.jsx","features/guests/GuestDirectory.jsx","features/audit/AuditWorkspace.jsx","features/services/ServicesWorkspace.jsx"])assert.ok(read(file).includes("data-hl-filterbar"),file)
 assert.match(read("features/guests/GuestsWorkspace.jsx"),/<GuestDirectory\s/)
 const css=read("pms-visual-system.module.css")
 assert.ok(css.includes('[data-hl-tabs="section"]'))
 assert.ok(css.includes('not([data-workspace="subscription"])'))
 assert.ok(css.includes('[data-hl-filterbar]'))
 assert.ok(css.includes('[data-hl-hero]'))
 const luminance=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0)
 const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05)
 for(const bg of ["#19283e","#22364d"])for(const fg of ["#f2f6fc","#dce6f3","#dce5ef"])assert.ok(contrast(bg,fg)>=4.5)
 assert.ok(contrast("#142338","#ffcf71")>=4.5)
})

test("legacy compact header reset never strips the new bar or hero surfaces",()=>{
 const app=readFileSync(new URL("../app/pms-next/PmsNextApp.jsx",import.meta.url),"utf8")
 assert.ok(app.includes("<style>{compact}</style>"))
 const shell=app+readFileSync(new URL("../app/pms-next/core/pmsCompact.mjs",import.meta.url),"utf8")
 assert.ok(shell.includes("[data-compact-controls]:not([data-hl-bar]):not([data-hl-hero])"))
 assert.ok(!shell.includes("[data-workspace] [data-compact-controls]{"))
})

test("shared navigation outlines remain visible at rest in both themes",()=>{
 const css=readFileSync(new URL("../app/pms-next/pms-visual-system.module.css",import.meta.url),"utf8")
 const catalogue=readFileSync(new URL("../app/pms-next/features/settings/addonExplorer.module.css",import.meta.url),"utf8")
 assert.ok(css.includes("border:1px solid var(--hl-tab-outline)!important"))
 assert.ok(css.includes('>button{color:#dce6f3!important;border-color:#c5a46a!important'))
 assert.ok(css.includes('--hl-tab-outline:#a77b36'))
 assert.ok(css.includes('--hl-tab-outline:#c5a46a'))
 assert.ok(css.includes('color:#142338!important;background:#ffcf71!important'))
 assert.ok(css.includes('button:not(:disabled):not(:is([aria-pressed=true],[aria-selected=true],[aria-current=page])):hover'))
 assert.ok(catalogue.includes('border:1px solid var(--hl-tab-outline,#a77b36)'))
 const lum=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0)
 const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05)
 for(const bg of ["#ffffff","#f5f3ef","#f0eee9"])assert.ok(contrast("#a77b36",bg)>=3)
 for(const bg of ["#19283e","#22364d","#111a2b","#0b1220"])assert.ok(contrast("#c5a46a",bg)>=3)
})
