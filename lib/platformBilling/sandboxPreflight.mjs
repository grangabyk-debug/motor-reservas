// Read-only preflight. No provider POST, no database mutations, no credentials returned.
export function sandboxReadConfig(env){
 const key=env.HL_BILLING_SANDBOX_SERVICE_ROLE_KEY,ref=env.HL_BILLING_SANDBOX_PROJECT_REF
 if(!key||!ref||!env.HL_BILLING_SANDBOX_SUPABASE_URL)return {status:"not_configured"}
 try{
 const url=new URL(env.HL_BILLING_SANDBOX_SUPABASE_URL),production=new URL(env.NEXT_PUBLIC_SUPABASE_URL)
 if(!/^[a-z0-9]{20}$/.test(ref)||url.protocol!=="https:"||url.hostname!==ref+".supabase.co"||url.hostname===production.hostname||url.pathname!=="/"||url.port||url.search||url.hash||url.username||url.password||[env.SUPABASE_SECRET_KEY,env.SUPABASE_SERVICE_ROLE_KEY].filter(Boolean).includes(key))return {status:"unsafe_target"}
 return {status:"configured",url:url.origin,key}
 }catch{return {status:"unsafe_target"}}
}
export async function checkSandbox(env,createClient){
 const c=sandboxReadConfig(env)
 if(c.status!=="configured")return {status:c.status}
 try{
 const client=createClient(c.url,c.key,{auth:{persistSession:false,autoRefreshToken:false}})
 const r=await client.from("hl_billing_test_attempts").select("id",{head:true,count:"exact"}).limit(1)
 if(r.error)return {status:"connection_or_permission_error"}
 if(!Number.isSafeInteger(r.count)||r.count<0)return {status:"unexpected_response"}
 return {status:"connected",attemptCount:r.count}
 }catch{return {status:"connection_or_permission_error"}}
}
export function buyerConfigured(env){
 return env.HL_BILLING_TEST_BUYER_ATTESTED==="true"&&/^[-a-z0-9_.+]+@testuser\.com$/i.test(env.HL_BILLING_TEST_BUYER_EMAIL||"")&&/^\d{1,16}$/.test(env.HL_BILLING_TEST_BUYER_ID||"")&&env.HL_BILLING_TEST_BUYER_ID!==env.HL_BILLING_TEST_SELLER_ID
}
