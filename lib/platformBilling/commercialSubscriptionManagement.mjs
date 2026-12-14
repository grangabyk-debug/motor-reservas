import {liveReadiness} from "./commercialReadiness.mjs";
import {verifyProviderSubscription} from "./commercialReconciliation.mjs";
const providerId=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const payerId=v=>(typeof v==="string"||Number.isSafeInteger(v))&&/^\d{1,16}$/.test(String(v));
const ms=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))?Date.parse(v):null;
// Recover only the exact durable order. Never interpret no search results as proof of no creation.
export async function recoverCommercialOrder({env,order,ledger,fetcher=fetch}){
 if(!order||!["claimed","uncertain"].includes(order.state)||order.providerSubscriptionId||
  order.sellerId!==env.HL_BILLING_MP_LIVE_SELLER_ID||order.applicationId!==env.HL_BILLING_MP_LIVE_APP_ID)
  return {status:"review"};
 if(!(await liveReadiness(env,fetcher)).sellerVerified)return {status:"review"};
 const token=env.HL_BILLING_MP_LIVE_ACCESS_TOKEN;
 async function get(path){const r=await fetcher("https://api.mercadopago.com"+path,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error("read_failed");return r.json()}
 try{
  const ids=new Set();let completed=false;
  for(let offset=0;offset<200;offset+=20){
   const q=new URLSearchParams({payer_email:order.payerEmail,offset:String(offset),limit:"20"});
   const result=await get("/preapproval/search?"+q.toString());
   if(!Array.isArray(result.results)||!Number.isSafeInteger(result.paging?.total)||result.paging.total<0)throw Error("incomplete_search");
   for(const x of result.results)if(x.external_reference==="HL-SUB-"+order.id){if(!providerId(x.id))throw Error("invalid_id");ids.add(x.id)}
   if(offset+result.results.length>=result.paging.total){completed=true;break}
   if(result.results.length!==20)break;
  }
  if(!completed||ids.size!==1)return {status:"review"};
  const id=[...ids][0],resource=await get("/preapproval/"+id);
  if(!payerId(resource.payer_id)||!resource.payer_email||resource.payer_email.toLowerCase()!==order.payerEmail.toLowerCase())return {status:"review"};
  // Require the original trial date if it was still in the future at consent time.
  if(ms(order.trialEndsAt)>ms(order.consentAt)&&ms(resource.auto_recurring?.start_date)!==ms(order.trialEndsAt))return {status:"review"};
  const checked=verifyProviderSubscription({...order,providerSubscriptionId:id,payerId:String(resource.payer_id)},resource);
  const saved=await ledger.adopt(order,{providerId:id,payerId:String(resource.payer_id),state:checked.state,modifiedAt:checked.modifiedAt});
  return {status:saved===true?"recovered":"review"};
 }catch{return {status:"review"}}
}
// Explicit cancellation only. Caller must authenticate owner, record consent and lock order.
// No refund, deletion or local access change from the PUT result.
export async function cancelCommercialRenewal({env,order,confirmed,ledger,fetcher=fetch}){
 if(confirmed!==true||env.HL_BILLING_LIVE_ENABLED!=="true"||!providerId(order?.providerSubscriptionId)||
  order.sellerId!==env.HL_BILLING_MP_LIVE_SELLER_ID||order.applicationId!==env.HL_BILLING_MP_LIVE_APP_ID)return {status:"disabled"};
 if(!(await liveReadiness(env,fetcher)).sellerVerified)return {status:"review"};
 const url="https://api.mercadopago.com/preapproval/"+order.providerSubscriptionId,headers={Authorization:"Bearer "+env.HL_BILLING_MP_LIVE_ACCESS_TOKEN,Accept:"application/json"};
 try{
  const get=async()=>{const r=await fetcher(url,{method:"GET",headers,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error("read_failed");return verifyProviderSubscription(order,await r.json())};
  const before=await get();
  if(before.state!=="cancelled"){
   if(await ledger.claimCancellation(order)!==true)return {status:"review"};
   try{await fetcher(url,{method:"PUT",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({status:"cancelled"}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)})}catch{}
  }
  const after=await get();
  if(after.state!=="cancelled")return {status:"review"};
  return {status:await ledger.recordCancellation(order,after)===true?"cancelled":"review"};
 }catch{return {status:"review"}}
}
