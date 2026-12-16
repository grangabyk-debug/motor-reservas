"use client"

import{useEffect,useMemo,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import FinanceDashboard from"./FinanceDashboard"
import NightAuditPanel from"./NightAuditPanel"
import DailyTrialBalance from"./DailyTrialBalance"
import FinancialAccountDirectory from"./FinancialAccountDirectory"
import PaymentsPanel from"./PaymentsPanel"
import PaymentAutomationPanel from"./PaymentAutomationPanel"
import OnlinePaymentsPanel from"./OnlinePaymentsPanel"
import DocumentsPanel from"./DocumentsPanel"
import ExpensesPanel from"./ExpensesPanel"
import FiscalLatamPanel from"./FiscalLatamPanel"
import s from"./finance.module.css"

import{PUBLIC_FINANCE_TABS}from"../../core/publicLaunchMenu.mjs"
const ALL_TABS=[
  ["dashboard","Resumen"],
  ["payments","Pagos"],
  ["automation","Automatización"],
  ["online","Cobros online"],
  ["documents","Facturas y documentos"],
  ["fiscal","Fiscal Argentina / LATAM"],
  ["expenses","Gastos"],
  ["nightaudit","Auditoría nocturna"],
  ["trialbalance","Balance diario"],
  ["houseaccounts","Cuentas internas"],
  ["receivables","Cuentas por cobrar"],
]

export default function FinanceWorkspace({propertyId,property,canOpenOlivia=false,onNavigate}){
  const[tab,setTab]=useState("dashboard"),[automationAllowed,setAutomationAllowed]=useState(null)
  const[auditContext,setAuditContext]=useState(null)
  const canAudit=auditContext?.property_id===propertyId&&auditContext?.capability==="manual_review_v1"
  const tabs=useMemo(()=>ALL_TABS.filter(([id])=>PUBLIC_FINANCE_TABS.includes(id)&&(!["nightaudit","trialbalance","houseaccounts","receivables"].includes(id)||canAudit)),[canAudit])
  useEffect(()=>{let alive=true;setAuditContext(null);if(!propertyId)return;supabase.rpc("hl_night_audit_context",{p_property_id:propertyId}).then(({data,error})=>{if(alive&&!error&&data?.property_id===propertyId&&data?.capability==="manual_review_v1")setAuditContext(data)}).catch(()=>{});return()=>{alive=false}},[propertyId])
  const validTab=value=>tabs.some(([id])=>id===value)
  useEffect(()=>{let alive=true;if(!propertyId)return;Promise.all([supabase.rpc("hl_can_property_action",{p_property_id:propertyId,p_action:"payments.create_request"}),supabase.rpc("hl_can_property_action",{p_property_id:propertyId,p_action:"payments.verify_request"})]).then(results=>{if(alive)setAutomationAllowed(results.some(result=>!result.error&&result.data===true))}).catch(()=>alive&&setAutomationAllowed(false));return()=>{alive=false}},[propertyId])
  useEffect(()=>{if(automationAllowed===false&&tab==="automation")setTab("dashboard")},[automationAllowed,tab])
  useEffect(()=>{if(typeof window==="undefined")return;const readUrl=()=>{const requested=new URL(window.location.href).searchParams.get("finance_tab");if(validTab(requested))setTab(requested);else setTab("dashboard")};const onRequested=event=>{if(validTab(event.detail))setTab(event.detail)};readUrl();window.addEventListener("hl:pms-finance-tab",onRequested);return()=>window.removeEventListener("hl:pms-finance-tab",onRequested)},[automationAllowed,canAudit])
  function chooseTab(next){if(!validTab(next))return;setTab(next);if(typeof window!=="undefined"){const url=new URL(window.location.href);if(next==="dashboard")url.searchParams.delete("finance_tab");else url.searchParams.set("finance_tab",next);window.history.replaceState({},"",url)}}
  const activeTab=validTab(tab)?tab:"dashboard"
  const navigation=<div className={s.tabs} data-hl-tabs aria-label="Finanzas">{tabs.map(([id,label])=><button key={id} className={activeTab===id?s.active:""} aria-pressed={activeTab===id} onClick={()=>chooseTab(id)}>{label}</button>)}</div>
  return <section className={s.page} data-hl-workspace="finance">
    {activeTab!=="dashboard"&&<header data-compact-controls data-hl-bar className={s.header}>{navigation}</header>}
    {activeTab==="dashboard"?<FinanceDashboard propertyId={propertyId} navigation={navigation}/>:activeTab==="payments"?<PaymentsPanel propertyId={propertyId}/>:activeTab==="automation"&&automationAllowed!==false?<PaymentAutomationPanel propertyId={propertyId}/>:activeTab==="online"?<OnlinePaymentsPanel propertyId={propertyId}/>:activeTab==="documents"?<DocumentsPanel propertyId={propertyId}/>:activeTab==="fiscal"?<FiscalLatamPanel propertyId={propertyId}/>:["houseaccounts","receivables"].includes(activeTab)&&canAudit?<FinancialAccountDirectory key={propertyId+":"+activeTab} propertyId={propertyId} kind={activeTab==="houseaccounts"?"internal":"receivable"} onOpenReservation={onNavigate?id=>onNavigate("reservations",{reservationId:id,restoreScroll:false}):undefined}/>:activeTab==="trialbalance"&&canAudit?<DailyTrialBalance key={propertyId} propertyId={propertyId} property={property} context={auditContext}/>:activeTab==="nightaudit"&&canAudit?<NightAuditPanel key={propertyId} propertyId={propertyId} context={auditContext} canOpenOlivia={canOpenOlivia} onOpenReservation={canOpenOlivia&&onNavigate?id=>onNavigate("reservations",{reservationId:id,restoreScroll:false}):undefined}/>:<ExpensesPanel propertyId={propertyId}/>} 
  </section>
}
