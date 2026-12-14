import{createClient}from"@supabase/supabase-js"
import{platformAdminAccess}from"../../../../../lib/platformAdminAccess.mjs"
import{checkTestMerchant}from"../../../../../lib/platformBilling/mercadoPagoTest.mjs"
import{checkSandbox,buyerConfigured}from"../../../../../lib/platformBilling/sandboxPreflight.mjs"
import{liveReadiness,summarizeContracts}from"../../../../../lib/platformBilling/commercialReadiness.mjs"
export const runtime="nodejs",dynamic="force-dynamic"
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}})
export async function GET(request){
 try{
 const authorization=request.headers.get("authorization"),url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
 if(!authorization?.startsWith("Bearer "))return json({error:"Acceso restringido."},403)
 if(!url||!key)return json({error:"Servicio no configurado."},503)
 const client=createClient(url,key,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}})
 if(await platformAdminAccess(client)!=="allowed")return json({error:"Acceso restringido."},403)
 const env=process.env
 const section=new URL(request.url).searchParams.get("section")
 if(section==="commercial"){
 const {data,error}=await client.rpc("hl_platform_admin_properties");
 if(error||data?.error||!Array.isArray(data?.properties))return json({error:"No se pudieron consultar los contratos."},503)
 return json({contracts:summarizeContracts(data.properties),chargesEnabled:false})
 }
 if(section==="ledger"){
 const secret=env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY;
 if(!secret)return json({error:"Registro financiero no configurado."},503)
 const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}})
 const counts=await Promise.all(["orders","periods","charges","payments","events"].map(key=>db.from("hl_platform_billing_"+key).select("*",{head:true,count:"exact"})))
 const pending=await db.from("hl_platform_billing_events").select("event_key",{head:true,count:"exact"}).in("state",["received","retry","processing"])
 const review=await db.from("hl_platform_billing_events").select("event_key",{head:true,count:"exact"}).eq("state","review")
 if([...counts,pending,review].some(x=>x.error||x.count==null))return json({error:"No se pudo consultar el registro financiero."},503)
 return json({ready:true,orders:counts[0].count,periods:counts[1].count,charges:counts[2].count,payments:counts[3].count,events:counts[4].count,pending:pending.count,review:review.count})
 }
 if(section==="live")return json({...await liveReadiness(env),checkoutEnabled:env.HL_BILLING_LIVE_ENABLED==="true"&&env.HL_BILLING_LIVE_RECONCILIATION_READY==="true",reconciliationEnabled:env.HL_BILLING_LIVE_RECONCILIATION_READY==="true",webhookEnabled:env.HL_BILLING_LIVE_WEBHOOK_ENABLED==="true"})
 const [merchant,sandbox]=await Promise.all([checkTestMerchant(env.HL_BILLING_MP_TEST_ACCESS_TOKEN,fetch,env.HL_BILLING_TEST_SELLER_ID),checkSandbox(env,createClient)])
 return json({mode:"diagnostic_only",chargesEnabled:false,configuration:{publicKey:!!env.HL_BILLING_MP_TEST_PUBLIC_KEY,accessToken:!!env.HL_BILLING_MP_TEST_ACCESS_TOKEN,webhook:!!env.HL_BILLING_MP_TEST_WEBHOOK_SECRET},merchant,sandbox,buyerConfigured:buyerConfigured(env)})
 }catch{return json({error:"Diagnóstico no disponible."},503)}
}
