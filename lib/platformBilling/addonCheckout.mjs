// Candidate: module checkout is a separate subscription, never a Starter renewal.
// No route imports this file until independent ledger and provider QA are approved.
import {ADDONS} from "../../app/marketing/planQuote.mjs";
import {liveReadiness} from "./commercialReadiness.mjs";
import {verifyPendingCommercialResource} from "./commercialCheckout.mjs";
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const email=v=>typeof v==="string"&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)&&!/@testuser\.com$/i.test(v);
export function prepareAddonCheckout(order,request){
 const item=ADDONS.find(a=>a.id===order?.moduleCode);
 if(!item||order.kind!=="addon"||!uuid(order.id)||!uuid(order.propertyId)||!uuid(order.consentActor)||!email(order.payerEmail)||!Number.isSafeInteger(order.amountCents)||order.amountCents<=0||order.currency!=="ARS"||order.cycle!=="monthly"||order.consentVersion!=="addon-monthly-v1"||request?.confirmed!==true||request.propertyId!==order.propertyId||request.actorId!==order.consentActor||request.moduleCode!==order.moduleCode||request.amountCents!==order.amountCents||request.consentVersion!==order.consentVersion)throw Error("addon_claim_mismatch");
 return {reason:"Habitación Llena - "+item.name,external_reference:"HL-ADDON-"+order.id,payer_email:order.payerEmail,status:"pending",auto_recurring:{frequency:1,frequency_type:"months",currency_id:"ARS",transaction_amount:order.amountCents/100},back_url:"https://www.habitacionllena.com/pms-next?view=subscription"};
}
export async function createAddonCheckout({env,ledger,request,fetcher=fetch}){
 if(env.HL_BILLING_ADDONS_ENABLED!=="true"||env.HL_BILLING_LIVE_ENABLED!=="true"||env.HL_BILLING_LIVE_WEBHOOK_ENABLED!=="true"||env.HL_BILLING_LIVE_RECONCILIATION_READY!=="true"||request?.confirmed!==true||!uuid(request.propertyId)||!uuid(request.actorId)||request.consentVersion!=="addon-monthly-v1"||!Number.isSafeInteger(request.amountCents)||request.amountCents<=0||!ADDONS.some(a=>a.id===request.moduleCode))return {status:"disabled"};
 const readiness=await liveReadiness(env,fetcher);
 if(!readiness.sellerVerified)return {status:"credentials_unverified"};
 // The trusted ledger must check catalog sale+operational flags, owner, base
 // and existing orders atomically. A caller cannot bypass those DB checks.
 const order=await ledger.claim(request);
 if(!order)return {status:"existing_order"};
 let result=null;
 try{
  if(order.sellerId!==env.HL_BILLING_MP_LIVE_SELLER_ID||order.applicationId!==env.HL_BILLING_MP_LIVE_APP_ID)throw Error("addon_provider_mismatch");
  const body=prepareAddonCheckout(order,request);
  const response=await fetcher("https://api.mercadopago.com/preapproval",{method:"POST",headers:{Authorization:"Bearer "+env.HL_BILLING_MP_LIVE_ACCESS_TOKEN,"Content-Type":"application/json","X-Idempotency-Key":order.id},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(response.ok)result=verifyPendingCommercialResource(await response.json(),body,order);
 }catch{}
 const saved=await ledger.finish(order.id,order.propertyId,order.moduleCode,result?{state:"pending",providerId:result.providerId,payerId:result.payerId,modifiedAt:result.modifiedAt}:{state:"uncertain"});
 return saved===true&&result?{status:"pending",checkout:result.checkout}:{status:"uncertain"};
}
