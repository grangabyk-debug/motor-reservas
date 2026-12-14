import{createClient}from"@supabase/supabase-js"
import{platformAdminAccess}from"../../../../../lib/platformAdminAccess.mjs"
import{sandboxConfig,createTestCheckout,readTestSubscription,verifyTestPair,inspectUncertainAttempt,recoverTestCheckout}from"../../../../../lib/platformBilling/testCheckoutFlow.mjs"
export const runtime="nodejs",dynamic="force-dynamic"
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}})
async function context(req){
 const auth=req.headers.get("authorization"),url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
 if(!auth?.startsWith("Bearer ")||!url||!key)return null
 const opts={auth:{persistSession:false,autoRefreshToken:false}},user=createClient(url,key,{...opts,global:{headers:{Authorization:auth}}})
 if(await platformAdminAccess(user)!=="allowed")return null
 const{data,error}=await user.auth.getUser();if(error||!data.user?.id)return null
 const config=sandboxConfig(process.env)
 return {actor:data.user.id,config,db:config?createClient(config.dbUrl,config.dbKey,opts):null}
}
export async function GET(req){
 try{const c=await context(req);if(!c)return json({error:"Acceso restringido."},403);if(!c.config)return json({enabled:false,testOnly:true})
 const {data,error}=await c.db.from("hl_billing_test_attempts").select("id,seller_id,buyer_id,amount_cents,provider_id,state,created_at").eq("seller_id",c.config.seller).eq("buyer_id",c.config.buyer).order("created_at",{ascending:false}).limit(1).maybeSingle()
 if(error)throw error
 if(!data){const verified=await verifyTestPair(c.config);return json({enabled:verified,testOnly:true,attempt:null,...(!verified?{reason:"test_identity_unverified"}:{buyerEvidence:c.config.buyerToken?"provider_api":"operator_attestation"})})}
 const detail=data.state==="pending"?await readTestSubscription({config:c.config,attempt:data}):null
 const recovery=["uncertain","claimed"].includes(data.state)?await inspectUncertainAttempt({config:c.config,attempt:data}):null
 return json({enabled:true,testOnly:true,attempt:{id:data.id,state:data.state,createdAt:data.created_at},detail,recovery})
 }catch{return json({error:"No se pudo verificar el piloto."},503)}
}
export async function POST(req){
 try{if(req.headers.get("origin")!=="https://www.habitacionllena.com")return json({error:"Origen no permitido."},403)
 const c=await context(req);if(!c)return json({error:"Acceso restringido."},403);if(!c.config)return json({error:"Piloto deshabilitado."},503)
 const raw=await req.text();if(raw.length>256)return json({error:"Solicitud inválida."},400);let b;try{b=JSON.parse(raw)}catch{return json({error:"Solicitud inválida."},400)}
 if(b?.confirmed===true&&b.action==="recover"&&Object.keys(b).length===2){
 const {data,error}=await c.db.from("hl_billing_test_attempts").select("id,seller_id,buyer_id,amount_cents,provider_id,state").eq("seller_id",c.config.seller).eq("buyer_id",c.config.buyer).order("created_at",{ascending:false}).limit(1).maybeSingle()
 if(error)throw error
 const ledger={adopt:async(attempt,providerId)=>{
 const r=await c.db.from("hl_billing_test_attempts").update({state:"pending",provider_id:providerId,updated_at:new Date().toISOString()}).eq("id",attempt.id).eq("seller_id",c.config.seller).eq("buyer_id",c.config.buyer).eq("amount_cents",attempt.amount_cents).eq("state","uncertain").is("provider_id",null).select("id").maybeSingle()
 if(r.error)throw r.error
 return r.data?.id===attempt.id
 }}
 const result=await recoverTestCheckout({config:c.config,attempt:data,confirmed:true,ledger})
 return json(result,result.status==="recovered"?200:409)
 }
 if(b?.confirmed!==true||Object.keys(b).length!==1)return json({error:"Confirmación requerida."},400)
 const ledger={claim:async p=>{const r=await c.db.rpc("hl_billing_test_claim",{p_actor:p.actor,p_seller:p.seller,p_buyer:p.buyer,p_amount_cents:p.amountCents,p_consent:true});if(r.error)throw r.error;return r.data},finish:async(id,state,providerId)=>{const r=await c.db.rpc("hl_billing_test_finish",{p_id:id,p_state:state,p_provider_id:providerId});if(r.error||r.data!==true)throw Error("No se pudo registrar el resultado.")}}
 return json(await createTestCheckout({config:c.config,actor:c.actor,confirmed:true,ledger}))
 }catch{return json({error:"Resultado no confirmado. Revisá el intento antes de repetir."},503)}
}
