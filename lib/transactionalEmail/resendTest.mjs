import{EMAIL_EXAMPLE,renderTransactionalEmail}from"./catalog.mjs"
export const TEST_SCENARIOS=Object.freeze({delivered:"delivered@resend.dev",bounced:"bounced@resend.dev"})
export const testConfigured=env=>Boolean(env.RESEND_API_KEY&&env.HOTEL_EMAIL_FROM)
export function authorizedTestAddress(scenario,adminEmail,env){
 if(env.HL_EMAIL_TEST_ENABLED!=="true"||!testConfigured(env))return null
 const allowed=String(env.HL_EMAIL_TEST_ADMIN||"").trim().toLowerCase(),actor=String(adminEmail||"").trim().toLowerCase()
 if(!allowed||allowed!==actor||!/^\S+@\S+\.\S+$/.test(actor))return null
 return scenario==="inbox"?actor:Object.hasOwn(TEST_SCENARIOS,scenario)?TEST_SCENARIOS[scenario]:null
}
export async function sendTemplateTest({id,scenario,adminEmail,env,fetcher=fetch,now=new Date()}){
 const recipient=authorizedTestAddress(scenario,adminEmail,env)
 if(!recipient)throw Error("test_not_authorized")
 const mail=renderTransactionalEmail(id,EMAIL_EXAMPLE,{test:true})
 const key="hl-starter-test/"+id+"/"+scenario+"/"+now.toISOString().slice(0,10)
 const r=await fetcher("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify({from:env.HOTEL_EMAIL_FROM,to:[recipient],...mail}),signal:AbortSignal.timeout(10000)})
 const result=await r.json().catch(()=>({}))
 if(!r.ok||typeof result.id!=="string"||!result.id)throw Error("provider_rejected")
 return{id:result.id,status:"accepted",scenario}
}
