import{createClient}from"@supabase/supabase-js";
import{cancelCommercialRenewal,recoverCommercialOrder}from"../../../../../lib/platformBilling/commercialSubscriptionManagement.mjs";
import{createCommercialCheckout}from"../../../../../lib/platformBilling/commercialCheckout.mjs";
export const runtime="nodejs",dynamic="force-dynamic";
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fields="id,property_id,subscription_id,consent_actor,consent_at,payer_email,amount_cents,currency,cycle,trial_ends_at,seller_id,application_id,state,provider_subscription_id,payer_id,cancel_requested_at";
const config=()=>process.env.HL_BILLING_LIVE_ENABLED==="true"&&process.env.HL_BILLING_LIVE_RECONCILIATION_READY==="true"&&process.env.HL_BILLING_LIVE_WEBHOOK_ENABLED==="true";
async function context(req,propertyId){
 const env=process.env,url=env.NEXT_PUBLIC_SUPABASE_URL,key=env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||env.NEXT_PUBLIC_SUPABASE_ANON_KEY,secret=env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY;
 const authorization=req.headers.get("authorization");
 if(!authorization?.startsWith("Bearer ")||!uuid.test(propertyId||"")||!url||!key||!secret)return null;
 const opts={auth:{persistSession:false,autoRefreshToken:false}};
 const userClient=createClient(url,key,{...opts,global:{headers:{Authorization:authorization}}});
 const {data,error}=await userClient.auth.getUser();
 const user=data?.user;
 if(error||!user?.id||!user.email||!user.email_confirmed_at)return null;
 const db=createClient(url,secret,opts);
 const [p,m,c]=await Promise.all([
 db.from("properties").select("id,owner_id").eq("id",propertyId).maybeSingle(),
 db.from("property_members").select("user_id").eq("property_id",propertyId).eq("user_id",user.id).eq("role","owner").maybeSingle(),
 db.from("platform_property_controls").select("account_enabled").eq("property_id",propertyId).maybeSingle()
 ]);
 if(p.error||m.error||c.error||!p.data||c.data?.account_enabled===false||(p.data.owner_id!==user.id&&!m.data))return null;
 return {user,db,propertyId};
}
async function offer(ctx){
 const {data:s,error}=await ctx.db.from("hotel_subscriptions").select("id,plan_code,status,billing_cycle,price_amount,price_currency,trial_ends_at,external_subscription_ref").eq("property_id",ctx.propertyId).maybeSingle();
 if(error)throw error;
 if(!s||s.plan_code!=="base"||s.billing_cycle!=="monthly"||s.price_currency!=="ARS"||!["trialing","active","grace","past_due"].includes(s.status))return null;
 const amountCents=Math.round(Number(s.price_amount)*100);
 if(!Number.isSafeInteger(amountCents)||amountCents<=0||Math.abs(Number(s.price_amount)*100-amountCents)>0.00001)return null;
 const {data:attempt,error:readError}=await ctx.db.from("hl_platform_billing_orders").select("state,provider_subscription_id,cancel_requested_at").eq("property_id",ctx.propertyId).eq("subscription_id",s.id).in("state",["claimed","uncertain","pending","authorized","paused","cancelled"]).order("created_at",{ascending:false}).limit(1).maybeSingle();
 if(readError)throw readError;
 return {amountCents,currency:"ARS",cycle:"monthly",trialEndsAt:s.trial_ends_at,consentVersion:"starter-monthly-v1",existing:attempt?.state??(s.external_subscription_ref?"linked":null),canCancel:Boolean(attempt?.provider_subscription_id&&["pending","authorized","paused"].includes(attempt.state)),canRecover:["claimed","uncertain"].includes(attempt?.state),cancellationRequested:Boolean(attempt?.cancel_requested_at)};
}
async function history(ctx){
 const rows=await ctx.db.from("hl_platform_billing_orders").select("id,state,provider_subscription_id").eq("property_id",ctx.propertyId).order("created_at",{ascending:false}).limit(20);
 if(rows.error)throw rows.error;
 const ids=(rows.data||[]).map(x=>x.id);
 if(!ids.length)return [];
 const p=await ctx.db.from("hl_platform_billing_payments").select("provider_payment_id,state,amount_cents,refunded_cents,currency,provider_modified_at").eq("property_id",ctx.propertyId).in("order_id",ids).order("provider_modified_at",{ascending:false}).limit(30);
 if(p.error)throw p.error;
 return (p.data||[]).map(x=>({reference:x.provider_payment_id,status:x.state,amountCents:Number(x.amount_cents),refundedCents:Number(x.refunded_cents),currency:x.currency,updatedAt:x.provider_modified_at}));
}
async function manage(ctx,action){
 const {data:d,error}=await ctx.db.from("hl_platform_billing_orders").select(fields).eq("property_id",ctx.propertyId).eq("seller_id",process.env.HL_BILLING_MP_LIVE_SELLER_ID).eq("application_id",process.env.HL_BILLING_MP_LIVE_APP_ID).in("state",["claimed","uncertain","pending","authorized","paused","cancelled"]).order("created_at",{ascending:false}).limit(1).maybeSingle();
 if(error||!d)return json({error:"No hay una adhesión disponible."},409);
 const order={id:d.id,propertyId:d.property_id,subscriptionId:d.subscription_id,consentActor:d.consent_actor,consentAt:d.consent_at,payerEmail:d.payer_email,amountCents:Number(d.amount_cents),currency:d.currency,cycle:d.cycle,trialEndsAt:d.trial_ends_at,sellerId:d.seller_id,applicationId:d.application_id,state:d.state,providerSubscriptionId:d.provider_subscription_id,payerId:d.payer_id};
 if(action==="recover"){
  const result=await recoverCommercialOrder({env:process.env,order,ledger:{adopt:async(o,x)=>{
   const {data,error}=await ctx.db.from("hl_platform_billing_orders").update({state:x.state,provider_subscription_id:x.providerId,payer_id:x.payerId,provider_modified_at:x.modifiedAt,updated_at:new Date().toISOString()}).eq("id",o.id).eq("property_id",ctx.propertyId).in("state",["claimed","uncertain"]).is("provider_subscription_id",null).select("id").maybeSingle();
   return !error&&data?.id===o.id;
  }}});
  return json(result,result.status==="recovered"?200:409);
 }
 if(!["pending","authorized","paused","cancelled"].includes(d.state)||!d.provider_subscription_id)return json({error:"La adhesión todavía está en revisión."},409);
 const result=await cancelCommercialRenewal({env:process.env,order,confirmed:true,ledger:{
  claimCancellation:async o=>{
   const {data,error}=await ctx.db.from("hl_platform_billing_orders").update({cancel_requested_at:new Date().toISOString(),cancel_requested_by:ctx.user.id}).eq("id",o.id).eq("property_id",ctx.propertyId).eq("provider_subscription_id",o.providerSubscriptionId).in("state",["pending","authorized","paused"]).is("cancel_requested_at",null).select("id").maybeSingle();
   return !error&&data?.id===o.id;
  },
  recordCancellation:async(o,x)=>{
   const {data,error}=await ctx.db.rpc("hl_platform_billing_record_subscription",{p_order:o.id,p_property:o.propertyId,p_provider:o.providerSubscriptionId,p_state:x.state,p_modified:x.modifiedAt});
   return !error&&data===true;
  }
 }});
 return json(result,result.status==="cancelled"?200:409);
}
export async function GET(req){
 if(!config())return json({enabled:false});
 try{
 const ctx=await context(req,new URL(req.url).searchParams.get("property_id"));
 if(!ctx)return json({error:"Acceso restringido."},403);
 const [terms,payments]=await Promise.all([offer(ctx),history(ctx)]);
 return json({enabled:true,offer:terms,payments});
 }catch{return json({error:"Contratación no disponible."},503)}
}
export async function POST(req){
 if(!config())return json({error:"Contratación aún no habilitada."},503);
 if(req.headers.get("origin")!=="https://www.habitacionllena.com")return json({error:"Origen no permitido."},403);
 try{
 const reader=req.body?.getReader();if(!reader)return json({error:"Solicitud inválida."},400);
 let raw="",size=0;const decoder=new TextDecoder();
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return json({error:"Solicitud inválida."},400)}raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode()}finally{reader.releaseLock()}
 let b;try{b=JSON.parse(raw)}catch{return json({error:"Solicitud inválida."},400)}
 if(b&&["cancel","recover"].includes(b.action)){
  if(b.confirmed!==true||Object.keys(b).sort().join(",")!=="action,confirmed,propertyId")return json({error:"Confirmá la operación."},400);
  const ctx=await context(req,b.propertyId);if(!ctx)return json({error:"Acceso restringido."},403);
  return manage(ctx,b.action);
 }
 if(!b||b.confirmed!==true||b.consentVersion!=="starter-monthly-v1"||!Number.isSafeInteger(b.amountCents)||b.amountCents<=0||Object.keys(b).sort().join(",")!=="amountCents,confirmed,consentVersion,propertyId,trialEndsAt")return json({error:"Confirmá las condiciones vigentes."},400);
 const ctx=await context(req,b.propertyId);if(!ctx)return json({error:"Acceso restringido."},403);
 const terms=await offer(ctx);
 if(!terms||terms.existing||terms.amountCents!==b.amountCents||terms.trialEndsAt!==b.trialEndsAt)return json({error:"El contrato cambió o ya existe una adhesión. Revisá el estado."},409);
 const ledger={
  claim:async request=>{
   const {data:id,error}=await ctx.db.rpc("hl_platform_billing_claim",{p_property:ctx.propertyId,p_actor:ctx.user.id,p_email:ctx.user.email,p_amount_cents:request.amountCents,p_trial_ends_at:terms.trialEndsAt,p_seller:process.env.HL_BILLING_MP_LIVE_SELLER_ID,p_app:process.env.HL_BILLING_MP_LIVE_APP_ID,p_consent_version:terms.consentVersion});
   if(error||!uuid.test(id||""))return null;
   const {data:d,error:readError}=await ctx.db.from("hl_platform_billing_orders").select(fields).eq("id",id).eq("property_id",ctx.propertyId).eq("state","claimed").single();
   if(readError||!d)throw Error("claim_unconfirmed");
   return {id:d.id,propertyId:d.property_id,subscriptionId:d.subscription_id,consentActor:d.consent_actor,payerEmail:d.payer_email,amountCents:Number(d.amount_cents),currency:d.currency,cycle:d.cycle,trialEndsAt:d.trial_ends_at,sellerId:d.seller_id,applicationId:d.application_id};
  },
  finish:async(id,propertyId,result)=>{
   const patch={state:result.state,updated_at:new Date().toISOString(),...(result.state==="pending"?{provider_subscription_id:result.providerId,payer_id:result.payerId,provider_modified_at:result.modifiedAt}:{})};
   const {data,error}=await ctx.db.from("hl_platform_billing_orders").update(patch).eq("id",id).eq("property_id",propertyId).eq("state","claimed").is("provider_subscription_id",null).select("id").maybeSingle();
   return !error&&data?.id===id;
  }
 };
 const result=await createCommercialCheckout({env:process.env,ledger,request:{confirmed:true,propertyId:ctx.propertyId,actorId:ctx.user.id,amountCents:b.amountCents}});
 return json(result,result.status==="pending"?200:409);
 }catch{return json({error:"Resultado no confirmado. No generes otra adhesión; contactá a soporte."},503)}
}
