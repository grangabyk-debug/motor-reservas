import {liveReadiness,prepareCommercialCheckout} from "./commercialReadiness.mjs";
import {matchPendingSubscription} from "./mercadoPagoTest.mjs";
const numericId=v=>(typeof v==="string"||Number.isSafeInteger(v))&&/^\d{1,16}$/.test(String(v));
const stamp=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))?Date.parse(v):null;
export function verifyPendingCommercialResource(resource,body,order){
 if(!matchPendingSubscription(resource,body)||!numericId(resource.collector_id)||
   String(resource.collector_id)!==String(order.sellerId)||!numericId(resource.application_id)||
   String(resource.application_id)!==String(order.applicationId)||!numericId(resource.payer_id)||
   !stamp(resource.last_modified)||resource.auto_recurring?.free_trial?.frequency>0||
   (body.auto_recurring.start_date&&stamp(resource.auto_recurring.start_date)!==stamp(body.auto_recurring.start_date))||
   (resource.payer_email&&resource.payer_email.toLowerCase()!==body.payer_email.toLowerCase()))
   throw Error("checkout_response_mismatch");
 return {providerId:resource.id,payerId:String(resource.payer_id),modifiedAt:new Date(resource.last_modified).toISOString(),checkout:resource.init_point};
}
// Candidate orchestration; do not wire to a public route until ledger and reconciliation are validated.
// ledger.claim must atomically lock the contract and return the committed order, with verified owner/email.
// ledger.finish must use CAS on state=claimed, check the property/order and unique provider ID.
export async function createCommercialCheckout({env,ledger,request,fetcher=fetch,now=Date.now()}){
 if(env.HL_BILLING_LIVE_ENABLED!=="true"||request?.confirmed!==true)return {status:"disabled"};
 const ready=await liveReadiness(env,fetcher);
 if(!ready.sellerVerified)return {status:"credentials_unverified"};
 const order=await ledger.claim(request);
 if(!order)return {status:"existing_order"};
 let result=null;
 try{
   if(order.sellerId!==env.HL_BILLING_MP_LIVE_SELLER_ID||order.applicationId!==env.HL_BILLING_MP_LIVE_APP_ID||
      order.propertyId!==request.propertyId||order.amountCents!==request.amountCents||order.consentActor!==request.actorId)
      throw Error("claim_mismatch");
   const body=prepareCommercialCheckout({order,payerEmail:order.payerEmail,consent:{orderId:order.id,confirmed:true,amountCents:request.amountCents,currency:"ARS",cycle:"monthly"},now});
   const response=await fetcher("https://api.mercadopago.com/preapproval",{method:"POST",
     headers:{Authorization:"Bearer "+env.HL_BILLING_MP_LIVE_ACCESS_TOKEN,"Content-Type":"application/json","X-Idempotency-Key":order.id},
     body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
   if(response.ok)result=verifyPendingCommercialResource(await response.json(),body,order);
 }catch{}
 // Even a timeout or malformed 2xx must remain blocked; never automatically repeat POST.
 const saved=await ledger.finish(order.id,order.propertyId,result?{state:"pending",providerId:result.providerId,payerId:result.payerId,modifiedAt:result.modifiedAt}:{state:"uncertain"});
 if(saved!==true||!result)return {status:"uncertain"};
 return {status:"pending",checkout:result.checkout};
}
