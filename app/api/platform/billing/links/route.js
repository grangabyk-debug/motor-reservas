import{createClient}from"@supabase/supabase-js";
import{platformAdminAccess}from"../../../../../lib/platformAdminAccess.mjs";
import{makeProposal}from"../../../../../lib/platformBilling/commercialProposal.mjs";
import{createOneTimeLink}from"../../../../../lib/platformBilling/oneTimePaymentLink.mjs";
export const runtime="nodejs",dynamic="force-dynamic",maxDuration=60;
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function context(req){
 const e=process.env,url=e.NEXT_PUBLIC_SUPABASE_URL,key=e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||e.NEXT_PUBLIC_SUPABASE_ANON_KEY,secret=e.SUPABASE_SECRET_KEY||e.SUPABASE_SERVICE_ROLE_KEY,auth=req.headers.get("authorization");
 if(!auth?.startsWith("Bearer ")||!url||!key||!secret)return null;
 const opts={auth:{persistSession:false,autoRefreshToken:false}},client=createClient(url,key,{...opts,global:{headers:{Authorization:auth}}});
 if(await platformAdminAccess(client)!=="allowed")return null;
 const {data}=await client.auth.getUser();if(!data?.user?.id)return null;
 return {actor:data.user.id,db:createClient(url,secret,opts)};
}
export async function GET(req){try{
 const ctx=await context(req);if(!ctx)return json({error:"Acceso restringido."},403);
 const enabled=process.env.HL_BILLING_LINKS_ENABLED==="true";
 const {data,error}=await ctx.db.from("hl_platform_payment_links").select("id,client_name,concept,amount_cents,state,checkout_url,expires_at,created_at,hl_platform_link_payments(provider_payment_id,amount_cents,refunded_cents,state)").order("created_at",{ascending:false}).limit(50);
 if(error)return json({enabled:false,links:[],unavailable:true});
 return json({enabled,links:data||[]});
 }catch{return json({error:"No disponible."},503)}}
export async function POST(req){try{
 const e=process.env;if(e.HL_BILLING_LINKS_ENABLED!=="true"||e.HL_BILLING_LIVE_WEBHOOK_ENABLED!=="true"||e.HL_BILLING_LIVE_RECONCILIATION_READY!=="true")return json({error:"Enlaces de pago todavía no habilitados."},503);
 if(req.headers.get("origin")!=="https://www.habitacionllena.com")return json({error:"Origen inválido."},403);
 const ctx=await context(req);if(!ctx)return json({error:"Acceso restringido."},403);
 const raw=await req.text();if(raw.length>12000)return json({error:"Solicitud inválida."},400);
 const b=JSON.parse(raw);if(b.confirmed!==true||!/^[0-9a-f-]{36}$/i.test(b.requestId||""))return json({error:"Confirmá el importe."},400);
 let p;try{p=makeProposal(b.proposal)}catch{return json({error:"Revisá el importe y los datos."},400)}
 if(!p.oneTimeCents)return json({error:"Ingresá un pago único."},400);
 const expiry=new Date(Date.now()+7*86400000).toISOString();
 const {data:o,error}=await ctx.db.from("hl_platform_payment_links").insert({id:b.requestId,actor_id:ctx.actor,client_name:p.propertyName,concept:p.concept,amount_cents:p.oneTimeCents,proposal:p,seller_id:e.HL_BILLING_MP_LIVE_SELLER_ID,application_id:e.HL_BILLING_MP_LIVE_APP_ID,expires_at:expiry}).select("id,state,amount_cents,concept,seller_id,application_id,expires_at").single();
 if(error||!o)return json({error:"Solicitud existente o no confirmada. Revisá el historial; no vuelvas a generarla."},409);
 const result=await createOneTimeLink({env:e,order:{id:o.id,state:o.state,amountCents:Number(o.amount_cents),concept:o.concept,sellerId:o.seller_id,applicationId:o.application_id,expiresAt:o.expires_at},finish:async patch=>{const {data,error}=await ctx.db.from("hl_platform_payment_links").update(patch).eq("id",o.id).eq("state","claimed").select("id").maybeSingle();return !error&&data?.id===o.id}});
 return json(result,result.status==="ready"?200:409);
 }catch{return json({error:"No se confirmó el enlace. Revisá el registro antes de volver a intentar."},503)}}
