// Candidate only: server-side decision for an independently persisted module order.
// Never call from a client, webhook payload or checkout return URL.
// The ledger adapter must fetch authenticated provider observations and commit the
// decision atomically; this module neither collects payment nor changes permissions.
import {ADDONS} from "../../app/marketing/planQuote.mjs";
import {periodBalance} from "./commercialReconciliation.mjs";

const BASE=new Set(["core_pms","finance","housekeeping","upselling"]);
const validId=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const timestamp=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))?Date.parse(v):NaN;
const result=(state,reason)=>({state,reason});
export function modulePurchaseOffer({moduleCode,release,accountEnabled,baseActive,ownerAuthorized,hasAccess,hasOpenOrder}){
 const item=ADDONS.find(a=>a.id===moduleCode);
 // Separate release approval from the display catalog. No module is sellable by default.
 if(!item||BASE.has(moduleCode)||item.status!=="Disponible"||release?.moduleCode!==moduleCode||release?.approved!==true||release?.amountCents!==item.monthly*100||!Number.isSafeInteger(release.amountCents)||release.amountCents<=0)return null;
 if(accountEnabled!==true||baseActive!==true||ownerAuthorized!==true||hasAccess!==false||hasOpenOrder!==false)return null;
 return {moduleCode,amountCents:release.amountCents,currency:"ARS",cycle:"monthly",consentVersion:"addon-monthly-v1"};
}
export function decideAddonActivation({order,period,payments,property,release,entitlement,now=Date.now()}){
 if(!Number.isFinite(now)||!order||!period||!property||!validId(order.id)||!validId(order.propertyId)||!validId(period.id)||order.kind!=="addon"||order.currency!=="ARS"||order.cycle!=="monthly"||!Number.isSafeInteger(order.amountCents)||order.amountCents<=0||!validId(order.consentActor)||!Number.isFinite(timestamp(order.consentAt))||order.consentVersion!=="addon-monthly-v1")return result("review","invalid_order");
 if(order.propertyId!==property.id||period.propertyId!==order.propertyId||period.orderId!==order.id||period.moduleCode!==order.moduleCode||period.amountCents!==order.amountCents||period.currency!=="ARS")return result("review","identity_mismatch");
 if(!ADDONS.some(a=>a.id===order.moduleCode)||BASE.has(order.moduleCode)||release?.moduleCode!==order.moduleCode||release.approved!==true||release.operational!==true)return result("review","module_unavailable");
 if(property.accountEnabled!==true||property.baseActive!==true)return result("restricted","base_or_admin_control");
 const start=timestamp(period.startsAt),end=timestamp(period.endsAt),due=timestamp(period.dueAt);
 if(!Number.isFinite(start)||!Number.isFinite(end)||!Number.isFinite(due)||end<=start||due<start||due>=end)return result("review","invalid_period");
 if(now<start)return result("pending","future_period");
 if(now>=end)return result("expired","period_ended");
 if(!Array.isArray(payments)||payments.some(p=>p.orderId!==order.id||p.periodId!==period.id||p.propertyId!==order.propertyId||p.moduleCode!==order.moduleCode))return result("review","payment_identity_mismatch");
 let balance;
 try{balance=periodBalance(order.amountCents,payments)}catch{return result("review","invalid_payment_evidence")}
 if(balance.state==="review")return result("review","payment_disputed_or_duplicate");
 if(balance.state!=="paid")return result("pending","payment_not_fully_approved");
 if(entitlement){
  if(entitlement.propertyId!==order.propertyId||entitlement.moduleCode!==order.moduleCode)return result("review","entitlement_identity_mismatch");
  if(entitlement.source!=="paid_addon"||entitlement.orderId!==order.id)return result("review","existing_entitlement_preserved");
  if(entitlement.periodId===period.id&&entitlement.validUntil===new Date(end).toISOString()&&entitlement.enabled===true)return result("already_active","idempotent");
  if(timestamp(entitlement.validUntil)>start)return result("review","overlapping_period");
 }
 return {state:"activate",grant:{propertyId:order.propertyId,moduleCode:order.moduleCode,source:"paid_addon",enabled:true,orderId:order.id,periodId:period.id,validFrom:new Date(start).toISOString(),validUntil:new Date(end).toISOString()}};
}
// This helper is intentionally not installed into production authorization yet.
// It must be enforced on the server as well as in the client snapshot.
export function paidAddonGrantValid(grant,{propertyId,moduleCode,now=Date.now()}){
 return Boolean(grant?.source==="paid_addon"&&grant.enabled===true&&grant.propertyId===propertyId&&grant.moduleCode===moduleCode&&Number.isFinite(now)&&timestamp(grant.validFrom)<=now&&now<timestamp(grant.validUntil));
}
