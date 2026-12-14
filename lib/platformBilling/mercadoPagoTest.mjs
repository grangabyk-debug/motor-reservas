import{subscriptionPreview}from"./estimate.mjs"
// Diagnostic only: never send POST/PUT or store payer/card information.
export async function checkTestMerchant(token,fetcher=fetch,expectedSellerId){
 if(!token)return {status:"not_configured",testAccountVerified:false}
 try{
 const r=await fetcher("https://api.mercadopago.com/users/me",{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)})
 if(!r.ok)return {status:r.status===401||r.status===403?"credentials_rejected":"provider_unavailable",testAccountVerified:false}
 const data=await r.json()
 if(!/^\d+$/.test(String(data?.id??"")))return {status:"unexpected_response",testAccountVerified:false}
 const testAccountVerified=Array.isArray(data.tags)&&data.tags.includes("test_user")
 return {status:"connected",testAccountVerified,site:typeof data.site_id==="string"&&/^ML[A-Z]$/.test(data.site_id)?data.site_id:null,...(expectedSellerId?{expectedSellerMatches:String(data.id)===expectedSellerId}: {})}
 }catch{return {status:"provider_unavailable",testAccountVerified:false}}
}
// Pure request construction for an isolated test harness; no network call or charge.
export function preparePendingSubscription({contract,payerEmail,reference,confirmed}){
 if(confirmed!==true)throw Error("Se requiere consentimiento explícito.")
 const terms=subscriptionPreview({amount:contract.amount,currency:contract.currency,cycle:contract.cycle})
 if(typeof payerEmail!=="string"||payerEmail.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payerEmail))throw Error("Correo inválido.")
 if(typeof reference!=="string"||!/^HL-TEST-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(reference))throw Error("Referencia de prueba inválida.")
 return{reason:"Habitación Llena - Suscripción de prueba",external_reference:reference,payer_email:payerEmail,auto_recurring:{frequency:1,frequency_type:"months",transaction_amount:terms.recurringCents/100,currency_id:"ARS"},back_url:"https://www.habitacionllena.com/pms-admin/facturacion",status:"pending"}
}
export function matchPendingSubscription(resource,expected){
 if(!resource||resource.external_reference!==expected.external_reference||resource.status!=="pending"||resource.auto_recurring?.currency_id!=="ARS"||Number(resource.auto_recurring?.transaction_amount)!==expected.auto_recurring.transaction_amount||resource.auto_recurring?.frequency!==1||resource.auto_recurring?.frequency_type!=="months")return false
 if(typeof resource.id!=="string"||!/^[a-zA-Z0-9_-]{1,128}$/.test(resource.id))return false
 try{const u=new URL(resource.init_point);return u.protocol==="https:"&&u.hostname==="www.mercadopago.com.ar"&&u.port===""&&!u.username&&!u.password&&u.pathname==="/subscriptions/checkout"&&u.searchParams.get("preapproval_id")===resource.id}catch{return false}
}
