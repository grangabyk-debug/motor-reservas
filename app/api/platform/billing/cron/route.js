import{createClient}from"@supabase/supabase-js";
import{timingSafeEqual}from"node:crypto";
import{liveReadiness}from"../../../../../lib/platformBilling/commercialReadiness.mjs";
import{providerReader}from"../../../../../lib/platformBilling/commercialEventProcessor.mjs";
import{commercialLedger,processCommercialBatch}from"../../../../../lib/platformBilling/commercialLedger.mjs";
export const runtime="nodejs",dynamic="force-dynamic",maxDuration=60;
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function GET(req){
 const e=process.env,secret=e.CRON_SECRET;
 const actual=Buffer.from(req.headers.get("authorization")||""),expected=Buffer.from("Bearer "+(secret||""));
 if(!secret||actual.length!==expected.length||!timingSafeEqual(actual,expected))return json({error:"forbidden"},403);
 if(e.HL_BILLING_LIVE_RECONCILIATION_READY!=="true")return json({enabled:false});
 const url=e.NEXT_PUBLIC_SUPABASE_URL,key=e.SUPABASE_SECRET_KEY||e.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)return json({error:"not_configured"},503);
 try{
  if(!(await liveReadiness(e)).sellerVerified)return json({error:"merchant_unverified"},503);
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const ledger=commercialLedger(db,{sellerId:e.HL_BILLING_MP_LIVE_SELLER_ID,applicationId:e.HL_BILLING_MP_LIVE_APP_ID});
  const result=await processCommercialBatch({ledger,read:providerReader(e.HL_BILLING_MP_LIVE_ACCESS_TOKEN),limit:1});
  // Local balances are already verified; do not synthesize a payment from time passing.
  const {data,error}=await db.from("hl_platform_billing_orders").select("id,property_id").eq("seller_id",e.HL_BILLING_MP_LIVE_SELLER_ID).eq("application_id",e.HL_BILLING_MP_LIVE_APP_ID).in("state",["authorized","paused","cancelled"]).order("id").limit(50);
  if(error)throw error;
  let updated=0,review=0;
  for(const o of data||[]){const state=await ledger.applyAccess({id:o.id,propertyId:o.property_id});if(state==="review")review++;else updated++}
  return json({enabled:true,events:result,checked:updated+review,review,limitReached:(data||[]).length===50});
 }catch{return json({error:"billing_job_not_confirmed"},503)}
}
