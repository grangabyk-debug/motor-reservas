import {reconcileOneTimeLink} from "./oneTimePaymentLink.mjs";
import {verifyProviderSubscription,verifyRecurringCharge} from "./commercialReconciliation.mjs";
const numeric=v=>/^\d{1,20}$/.test(String(v??""));
const ref=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const date=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
export function providerReader(token,fetcher=fetch){
 if(typeof token!=="string"||!token.startsWith("APP_USR-"))throw Error("commercial_token_missing");
 return async(path)=>{
  if(!/^\/(preapproval\/[A-Za-z0-9_-]+|authorized_payments\/[0-9]+|v1\/payments\/[0-9]+)$/.test(path))throw Error("invalid_resource");
  const response=await fetcher("https://api.mercadopago.com"+path,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error("provider_read_failed");
  return response.json();
 };
}
// Single resource event processing. Adapter must lock and commit database writes atomically.
// Unknown IDs are reviewed, never matched by amount or email.
export async function reconcileCommercialEvent({event,ledger,read}){
 if(event.topic==="subscription_preapproval"){
  if(!ref(event.resource_id))throw Error("invalid_resource");
  const order=await ledger.orderByProviderId(event.resource_id);
  if(!order)return "review";
  const resource=await read("/preapproval/"+event.resource_id);
  const observation=verifyProviderSubscription(order,resource);
  await ledger.recordSubscription(order,observation);
  if(observation.state==="authorized"){
   if(!observation.nextPaymentDate)return "review";
   const schedule=await ledger.schedulePeriod(order,observation.nextPaymentDate);
   if(!["scheduled","existing"].includes(schedule))return "review";
  }
  return "processed";
 }
 let chargeId;
 if(event.topic==="subscription_authorized_payment")chargeId=event.resource_id;
 else if(event.topic==="payment"){
  if(!numeric(event.resource_id))throw Error("invalid_payment");
  // Known payment mapping only: an early payment event waits for its recurring invoice.
  if(ledger.linkById){const payment=await read("/v1/payments/"+event.resource_id);if(String(payment.id)!==String(event.resource_id))throw Error("payment_identity_mismatch");const result=await reconcileOneTimeLink({payment,ledger});if(result!==null)return result;}
  const link=await ledger.chargeByPaymentId(event.resource_id);
  if(!link)return "retry";
  chargeId=link.chargeId;
 }else return "review";
 if(!numeric(chargeId))throw Error("invalid_charge");
 const charge=await read("/authorized_payments/"+chargeId);
 if(String(charge.id)!==String(chargeId)||!ref(charge.preapproval_id))throw Error("charge_identity_mismatch");
 const order=await ledger.orderByProviderId(charge.preapproval_id);
 if(!order)return "review";
 const sub=await read("/preapproval/"+order.providerSubscriptionId);
 const due=date(charge.debit_date);
 if(!due)return "review";
 let period=await ledger.periodByDue(order.id,order.propertyId,due);
 if(!period){
  // The invoice may arrive before the authorization event. Verify the exact linked invoice
  // before asking the SQL calendar guard to accept the provider date.
  const verifiedSubscription=verifyProviderSubscription(order,sub);
  if(verifiedSubscription.state!=="authorized")return "review";
  verifyRecurringCharge({order,period:{id:null,orderId:order.id,propertyId:order.propertyId,currency:order.currency,amountCents:order.amountCents,dueAt:due},subscription:sub,charge,payment:null});
  await ledger.recordSubscription(order,verifiedSubscription);
  if(!["scheduled","existing"].includes(await ledger.schedulePeriod(order,due)))return "review";
  period=await ledger.periodByDue(order.id,order.propertyId,due);
  if(!period)return "retry";
 }
 const paymentId=event.topic==="payment"?event.resource_id:charge.payment?.id;
 // Historical payment notifications may refer to a previous attempt. Do not overwrite
 // the current attempt's mapping; require a known link and reviewed provider history.
 if(paymentId!=null&&(!numeric(paymentId)||String(paymentId)!==String(charge.payment?.id)))return "review";
 const payment=paymentId==null?null:await read("/v1/payments/"+paymentId);
 const verified=verifyRecurringCharge({order,period,subscription:sub,charge,payment});
 await ledger.recordChargeAndPayment(verified);
 if(ledger.applyAccess)await ledger.applyAccess(order);
 const next=verifyProviderSubscription(order,sub);
 if(next.state==="authorized"&&next.nextPaymentDate&&Date.parse(next.nextPaymentDate)>Date.parse(due)){
  if(!["scheduled","existing"].includes(await ledger.schedulePeriod(order,next.nextPaymentDate)))return "review";
 }
 return "processed";
}
// Separate from contract activation: a verified current period must be paid.
// Missing period/evidence or provider disputes require review, not an automatic suspension.
export function accessDecision({now=Date.now(),trialEndsAt,period,balance,providerState,accountEnabled=true}){
 if(!accountEnabled)return {state:"restricted",reason:"administrative_control"};
 if(!Number.isFinite(now))throw Error("invalid_now");
 if(trialEndsAt&&Date.parse(trialEndsAt)>now)return {state:"trialing",until:date(trialEndsAt)};
 if(!period||!balance||!date(period.startsAt)||!date(period.endsAt)||!date(period.dueAt))return {state:"review"};
 const start=Date.parse(period.startsAt),end=Date.parse(period.endsAt),due=Date.parse(period.dueAt);
 if(end<=start||now<start||now>=end||due<start||due>=end||balance.state==="review")return {state:"review"};
 if(balance.state==="paid")return {state:"active",until:date(period.endsAt),renewal:providerState==="cancelled"?"cancelled":"as_registered"};
 if(!["unpaid","partial"].includes(balance.state))return {state:"review"};
 if(now<due)return {state:"review"};
 const grace=due+7*86400000;
 return now<grace?{state:"grace",until:new Date(grace).toISOString()}:{state:"past_due",reason:"verified_unpaid"};
}
