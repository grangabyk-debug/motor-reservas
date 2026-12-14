// Normalize only resources fetched from the authenticated Mercado Pago API.
// Webhook bodies and browser redirects are never evidence of a payment.
const id = v => (typeof v === "string" || Number.isSafeInteger(v)) && /^\d{1,20}$/.test(String(v));
const ref = v => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const instant = v => typeof v === "string" && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null;
const cents = v => {
  if ((typeof v !== "number" && typeof v !== "string") || !/^\d+(\.\d{1,2})?$/.test(String(v))) return null;
  const n=Math.round(Number(v)*100);
  return Number.isSafeInteger(n)&&n>=0?n:null;
};
const states = new Set(["approved","pending","rejected","cancelled","refunded","charged_back","in_process","in_mediation","authorized"]);
export function verifyProviderSubscription(order, resource) {
  if (!order || !resource || !ref(order.providerSubscriptionId) ||
      resource.id!==order.providerSubscriptionId || resource.external_reference!=="HL-SUB-"+order.id ||
      !id(resource.collector_id) || String(resource.collector_id)!==String(order.sellerId) ||
      !id(resource.application_id) || String(resource.application_id)!==String(order.applicationId) ||
      !id(resource.payer_id) || !id(order.payerId) || String(resource.payer_id)!==String(order.payerId) ||
      resource.auto_recurring?.currency_id!=="ARS" || order.currency!=="ARS" ||
      cents(resource.auto_recurring?.transaction_amount)!==order.amountCents ||
      resource.auto_recurring?.frequency!==1 || resource.auto_recurring?.frequency_type!=="months" ||
      !["pending","authorized","paused","cancelled"].includes(resource.status)) throw Error("subscription_mismatch");
  const modifiedAt=instant(resource.last_modified);
  if (!modifiedAt) throw Error("subscription_timestamp_missing");
  return {state:resource.status,modifiedAt,nextPaymentDate:instant(resource.next_payment_date)};
}
export function verifyRecurringCharge({order,period,subscription,charge,payment}) {
  verifyProviderSubscription(order,subscription);
  if (!period || period.orderId!==order.id || period.propertyId!==order.propertyId ||
      period.currency!=="ARS" || period.amountCents!==order.amountCents ||
      !charge || !id(charge.id) || charge.preapproval_id!==subscription.id ||
      charge.currency_id!=="ARS" || charge.type!=="scheduled" ||
      cents(charge.transaction_amount)!==period.amountCents) throw Error("charge_mismatch");
  const due=instant(charge.debit_date);
  // Require a pre-established schedule, never infer the period from the payment date.
  // A changed provider schedule must be reconciled explicitly before payment allocation.
  if (!due || due!==instant(period.dueAt)) throw Error("period_mismatch");
  const base={orderId:order.id,propertyId:order.propertyId,periodId:period.id,chargeId:String(charge.id),dueAt:due};
  if (payment==null) return {...base,payment:null};
  if (!id(charge.payment?.id) || !id(payment.id) || String(charge.payment.id)!==String(payment.id) ||
      !id(payment.collector_id) || String(payment.collector_id)!==String(order.sellerId) ||
      !id(payment.payer?.id) || String(payment.payer.id)!==String(order.payerId) ||
      payment.live_mode!==true || payment.currency_id!=="ARS" ||
      payment.description==="Recurring payment validation" || !states.has(payment.status) ||
      cents(payment.transaction_amount)!==period.amountCents) throw Error("payment_mismatch");
  const refunded=cents(payment.transaction_amount_refunded);
  const modifiedAt=instant(payment.date_last_updated);
  if (refunded===null || refunded>period.amountCents || !modifiedAt) throw Error("payment_details_missing");
  return {...base,payment:{id:String(payment.id),state:payment.status,amountCents:period.amountCents,refundedCents:refunded,currency:"ARS",modifiedAt}};
}
// A repeated delivery of the same payment is not another payment.
// Conflicting observations at the same timestamp require human review.
export function latestPayment(previous,next) {
  if (!previous) return next;
  if (previous.id!==next.id || previous.currency!==next.currency || previous.amountCents!==next.amountCents)
    throw Error("payment_identity_mismatch");
  const a=Date.parse(previous.modifiedAt), b=Date.parse(next.modifiedAt);
  if (!Number.isFinite(a)||!Number.isFinite(b)) throw Error("payment_timestamp_invalid");
  if (b<a) return previous;
  if (b===a && (previous.state!==next.state || previous.refundedCents!==next.refundedCents))
    throw Error("payment_conflict");
  return b===a?previous:next;
}
export function periodBalance(expectedCents,observations) {
  if (!Number.isSafeInteger(expectedCents)||expectedCents<=0||!Array.isArray(observations)) throw Error("period_invalid");
  const unique=new Map();
  for(const p of observations){
    if(!p || !id(p.id) || p.currency!=="ARS" || !states.has(p.state) ||
      !Number.isSafeInteger(p.amountCents)||p.amountCents!==expectedCents ||
      !Number.isSafeInteger(p.refundedCents)||p.refundedCents<0||p.refundedCents>p.amountCents ||
      !instant(p.modifiedAt)) throw Error("payment_invalid");
    unique.set(p.id,latestPayment(unique.get(p.id),p));
  }
  let received=0;
  for(const p of unique.values()) if(p.state==="approved") received+=p.amountCents-p.refundedCents;
  if(!Number.isSafeInteger(received)) throw Error("payment_overflow");
  const disputed=[...unique.values()].some(p=>p.state==="charged_back"||p.state==="in_mediation");
  return {receivedCents:received,outstandingCents:Math.max(0,expectedCents-received),
    state:disputed||received>expectedCents?"review":received===expectedCents?"paid":received>0?"partial":"unpaid"};
}
