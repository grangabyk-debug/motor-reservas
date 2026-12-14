import{createClient}from"@supabase/supabase-js";
import{receiveCommercialEvent}from"../../../../../../lib/platformBilling/commercialWebhookInbox.mjs";
export const runtime="nodejs",dynamic="force-dynamic";
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const configured=()=>process.env.HL_BILLING_LIVE_WEBHOOK_ENABLED==="true"&&Boolean(process.env.HL_BILLING_MP_LIVE_WEBHOOK_SECRET)&&process.env.HL_BILLING_MP_LIVE_WEBHOOK_SECRET!==process.env.HL_BILLING_MP_TEST_WEBHOOK_SECRET;
export async function GET(){return json({service:"commercial-billing-inbox",enabled:configured(),reconcilesOnReceipt:false})}
export async function POST(req){
 const env=process.env,url=env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY;
 if(!configured()||!url||!key)return json({error:"receiver_disabled"},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 return receiveCommercialEvent(req,{secret:env.HL_BILLING_MP_LIVE_WEBHOOK_SECRET,enabled:true,record:async event=>{
  const {error}=await db.from("hl_platform_billing_events").upsert(event,{onConflict:"event_key",ignoreDuplicates:true});
  return !error;
 }});
}
