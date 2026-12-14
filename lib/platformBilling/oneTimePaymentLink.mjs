import{liveReadiness}from"./commercialReadiness.mjs";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validPaymentLink(url,id){try{const u=new URL(url);return ["https://www.mercadopago.com.ar","https://www.mercadopago.com"].includes(u.origin)&&!u.username&&!u.password&&/^\/(mla\/)?checkout\/(start|pay)$/.test(u.pathname)&&u.searchParams.get("pref_id")===id}catch{return false}}
export async function createOneTimeLink({env,order,finish,fetcher=fetch}){
 if(env.HL_BILLING_LINKS_ENABLED!=="true"||!uuid.test(order?.id||"")||order.state!=="claimed"||!Number.isSafeInteger(order.amountCents)||order.amountCents<1||order.sellerId!==env.HL_BILLING_MP_LIVE_SELLER_ID||order.applicationId!==env.HL_BILLING_MP_LIVE_APP_ID)return {status:"disabled"};
 if(!(await liveReadiness(env,fetcher)).sellerVerified)return {status:"review"};
 const body={items:[{id:order.id,title:"Habitación Llena - "+order.concept,quantity:1,currency_id:"ARS",unit_price:order.amountCents/100}],external_reference:"HL-LINK-"+order.id,expires:true,expiration_date_from:new Date().toISOString(),expiration_date_to:order.expiresAt,notification_url:"https://www.habitacionllena.com/api/platform/billing/mercadopago/live-webhook?source_news=webhooks"};
 let confirmed=null;
 try{const r=await fetcher("https://api.mercadopago.com/checkout/preferences",{method:"POST",headers:{Authorization:"Bearer "+env.HL_BILLING_MP_LIVE_ACCESS_TOKEN,"Content-Type":"application/json","X-Idempotency-Key":order.id},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
 if(r.ok){const x=await r.json(),item=x.items?.[0];if(typeof x.id==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(x.id)&&String(x.collector_id)===order.sellerId&&x.external_reference===body.external_reference&&x.items?.length===1&&item?.currency_id==="ARS"&&item?.quantity===1&&Math.round(Number(item.unit_price)*100)===order.amountCents&&validPaymentLink(x.init_point,x.id))confirmed={state:"ready",provider_preference_id:x.id,checkout_url:x.init_point}}}catch{}
 const saved=await finish(confirmed||{state:"uncertain"});
 return saved&&confirmed?{status:"ready",url:confirmed.checkout_url}:{status:"review"};
}
export async function reconcileOneTimeLink({payment,ledger}){
 const id=typeof payment?.external_reference==="string"&&payment.external_reference.startsWith("HL-LINK-")?payment.external_reference.slice(8):"";
 if(!uuid.test(id))return null;
 const link=await ledger.linkById(id);
 const asCents=v=>((typeof v==="number"||typeof v==="string")&&/^\d+(\.\d{1,2})?$/.test(String(v)))?Math.round(Number(v)*100):NaN;
 const amount=asCents(payment.transaction_amount),refunded=asCents(payment.transaction_amount_refunded);
 if(!link||link.state!=="ready"||payment.live_mode!==true||String(payment.collector_id)!==link.seller_id||payment.currency_id!=="ARS"||amount!==Number(link.amount_cents)||!Number.isSafeInteger(refunded)||refunded<0||refunded>amount||!/^\d{1,20}$/.test(String(payment.id))||!Number.isFinite(Date.parse(payment.date_last_updated)))return "review";
 await ledger.recordLinkPayment(link.id,{id:String(payment.id),amount,refunded,state:payment.status,modified:new Date(payment.date_last_updated).toISOString()});
 if(ledger.linkPaymentBalance){const balance=await ledger.linkPaymentBalance(link.id);if(balance.review||balance.receivedCents>amount)return "review";}
 return "processed";
}
