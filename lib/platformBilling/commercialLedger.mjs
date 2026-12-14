import {periodBalance} from "./commercialReconciliation.mjs";
import {reconcileCommercialEvent} from "./commercialEventProcessor.mjs";
const orderFields="id,property_id,provider_subscription_id,payer_id,seller_id,application_id,amount_cents,currency";
const periodFields="id,property_id,order_id,starts_at,ends_at,due_at,amount_cents,currency";
function assertResult(result){if(result.error)throw Error("billing_db_error");return result.data}
function orderRow(r){return r?{id:r.id,propertyId:r.property_id,providerSubscriptionId:r.provider_subscription_id,payerId:r.payer_id,sellerId:r.seller_id,applicationId:r.application_id,amountCents:Number(r.amount_cents),currency:r.currency}:null}
function periodRow(r){return r?{id:r.id,propertyId:r.property_id,orderId:r.order_id,startsAt:r.starts_at,endsAt:r.ends_at,dueAt:r.due_at,amountCents:Number(r.amount_cents),currency:r.currency}:null}
export function commercialLedger(db,{sellerId,applicationId}){
 return {
  async linkById(id){return assertResult(await db.from("hl_platform_payment_links").select("id,state,seller_id,application_id,amount_cents").eq("id",id).eq("seller_id",sellerId).eq("application_id",applicationId).maybeSingle())},
  async linkPaymentBalance(id){const rows=assertResult(await db.from("hl_platform_link_payments").select("amount_cents,refunded_cents,state").eq("link_id",id))||[];return {receivedCents:rows.reduce((sum,p)=>sum+(p.state==="approved"?Number(p.amount_cents)-Number(p.refunded_cents):0),0),review:rows.some(p=>["charged_back","in_mediation"].includes(p.state))}},
  async recordLinkPayment(id,p){if(assertResult(await db.rpc("hl_platform_record_link_payment",{p_link:id,p_id:p.id,p_amount:p.amount,p_refunded:p.refunded,p_state:p.state,p_modified:p.modified}))!==true)throw Error("link_payment_not_saved")},
  async applyAccess(order){return assertResult(await db.rpc("hl_platform_billing_apply_access",{p_order:order.id,p_property:order.propertyId}))},
  async orderByProviderId(id){return orderRow(assertResult(await db.from("hl_platform_billing_orders").select(orderFields).eq("provider_subscription_id",id).eq("seller_id",sellerId).eq("application_id",applicationId).maybeSingle()))},
  async periodByDue(orderId,propertyId,due){return periodRow(assertResult(await db.from("hl_platform_billing_periods").select(periodFields).eq("order_id",orderId).eq("property_id",propertyId).eq("due_at",due).maybeSingle()))},
  async chargeByPaymentId(id){const r=assertResult(await db.from("hl_platform_billing_payments").select("provider_charge_id").eq("provider_payment_id",id).maybeSingle());return r?{chargeId:r.provider_charge_id}:null},
  async recordSubscription(order,o){if(assertResult(await db.rpc("hl_platform_billing_record_subscription",{p_order:order.id,p_property:order.propertyId,p_provider:order.providerSubscriptionId,p_state:o.state,p_modified:o.modifiedAt}))!==true)throw Error("subscription_not_saved")},
  async schedulePeriod(order,due){return assertResult(await db.rpc("hl_platform_billing_schedule_period",{p_order:order.id,p_property:order.propertyId,p_due:due}))},
  async recordChargeAndPayment(v){const p=v.payment;if(assertResult(await db.rpc("hl_platform_billing_record_charge",{p_charge:v.chargeId,p_period:v.periodId,p_order:v.orderId,p_property:v.propertyId,p_due:v.dueAt,p_payment:p?.id??null,p_amount:p?.amountCents??null,p_refunded:p?.refundedCents??null,p_state:p?.state??null,p_modified:p?.modifiedAt??null}))!==true)throw Error("charge_not_saved")},
  async claimEvents(limit){return assertResult(await db.rpc("hl_platform_billing_claim_events",{p_limit:limit}))||[]},
  async finishEvent(e,state){return assertResult(await db.rpc("hl_platform_billing_finish_event",{p_key:e.event_key,p_lease:e.lease_id,p_state:state}))===true},
  async balance(period){const rows=assertResult(await db.from("hl_platform_billing_payments").select("provider_payment_id,state,amount_cents,refunded_cents,currency,provider_modified_at").eq("period_id",period.id).eq("order_id",period.orderId).eq("property_id",period.propertyId));return periodBalance(period.amountCents,(rows||[]).map(p=>({id:p.provider_payment_id,state:p.state,amountCents:Number(p.amount_cents),refundedCents:Number(p.refunded_cents),currency:p.currency,modifiedAt:p.provider_modified_at})))}
 };
}
export async function processCommercialBatch({ledger,read,limit=3}){
 const events=await ledger.claimEvents(limit),counts={processed:0,review:0,retry:0,ignored:0,leaseLost:0};
 // Bounded batch; no payment POST, no local access changes.
 for(const event of events){
  let state="retry";
  try{state=await reconcileCommercialEvent({event,ledger,read});if(!["processed","review","retry","ignored"].includes(state))state="review"}catch(e){if(/mismatch|invalid|conflict|missing/.test(String(e?.message)))state="review"}
  if(await ledger.finishEvent(event,state))counts[state]++;else counts.leaseLost++;
 }
 return counts;
}
