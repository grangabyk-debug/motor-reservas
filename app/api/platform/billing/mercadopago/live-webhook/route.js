import{after}from"next/server";
import{liveReadiness}from"../../../../../../lib/platformBilling/commercialReadiness.mjs";
import{providerReader}from"../../../../../../lib/platformBilling/commercialEventProcessor.mjs";
import{commercialLedger,processCommercialBatch}from"../../../../../../lib/platformBilling/commercialLedger.mjs";
import{createClient}from"@supabase/supabase-js";
import{receiveCommercialEvent}from"../../../../../../lib/platformBilling/commercialWebhookInbox.mjs";
export const runtime="nodejs",dynamic="force-dynamic",maxDuration=60;
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const configured=()=>process.env.HL_BILLING_LIVE_WEBHOOK_ENABLED==="true"&&Boolean(process.env.HL_BILLING_MP_LIVE_WEBHOOK_SECRET)&&process.env.HL_BILLING_MP_LIVE_WEBHOOK_SECRET!==process.env.HL_BILLING_MP_TEST_WEBHOOK_SECRET;
export async function GET(){return json({service:"commercial-billing-inbox",enabled:configured(),reconcilesOnReceipt:false})}
export async function POST(req){
 const env=process.env,url=env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY;
 if(!configured()||!url||!key)return json({error:"receiver_disabled"},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const response=await receiveCommercialEvent(req,{secret:env.HL_BILLING_MP_LIVE_WEBHOOK_SECRET,enabled:true,applicationId:env.HL_BILLING_MP_LIVE_APP_ID,record:async event=>{
  const {error}=await db.from("hl_platform_billing_events").upsert(event,{onConflict:"event_key",ignoreDuplicates:true});
  if(!error)console.info("hl_billing_commercial_hint_received",event.topic);
  else console.warn("hl_billing_commercial_hint_not_saved");
  return !error;
 }});
 if(response.ok&&env.HL_BILLING_LIVE_RECONCILIATION_READY==="true")after(async()=>{
  try{
   if(!(await liveReadiness(env)).sellerVerified)return;
   const ledger=commercialLedger(db,{sellerId:env.HL_BILLING_MP_LIVE_SELLER_ID,applicationId:env.HL_BILLING_MP_LIVE_APP_ID});
   await processCommercialBatch({ledger,read:providerReader(env.HL_BILLING_MP_LIVE_ACCESS_TOKEN),limit:1});
  }catch{console.warn("hl_billing_reconciliation_not_confirmed")}
 });
 return response;
}
