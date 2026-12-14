import{createClient}from"@supabase/supabase-js";
import{platformAdminAccess}from"../../../../../lib/platformAdminAccess.mjs";
import{liveReadiness}from"../../../../../lib/platformBilling/commercialReadiness.mjs";
import{providerReader}from"../../../../../lib/platformBilling/commercialEventProcessor.mjs";
import{commercialLedger,processCommercialBatch}from"../../../../../lib/platformBilling/commercialLedger.mjs";
export const runtime="nodejs",dynamic="force-dynamic",maxDuration=60;
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(req){
 const env=process.env;
 if(env.HL_BILLING_LIVE_RECONCILIATION_READY!=="true")return json({error:"Conciliación no habilitada."},503);
 const url=env.NEXT_PUBLIC_SUPABASE_URL,key=env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||env.NEXT_PUBLIC_SUPABASE_ANON_KEY,secret=env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY,auth=req.headers.get("authorization");
 if(req.headers.get("origin")!=="https://www.habitacionllena.com"||!auth?.startsWith("Bearer ")||!url||!key||!secret)return json({error:"Acceso restringido."},403);
 try{
  const opts={auth:{persistSession:false,autoRefreshToken:false}},client=createClient(url,key,{...opts,global:{headers:{Authorization:auth}}});
  if(await platformAdminAccess(client)!=="allowed")return json({error:"Acceso restringido."},403);
  if(!(await liveReadiness(env)).sellerVerified)return json({error:"Cuenta comercial no verificada."},503);
  const db=createClient(url,secret,opts),ledger=commercialLedger(db,{sellerId:env.HL_BILLING_MP_LIVE_SELLER_ID,applicationId:env.HL_BILLING_MP_LIVE_APP_ID});
  return json(await processCommercialBatch({ledger,read:providerReader(env.HL_BILLING_MP_LIVE_ACCESS_TOKEN),limit:1}));
 }catch{return json({error:"No se confirmó la conciliación. Los eventos conservan su registro."},503)}
}
