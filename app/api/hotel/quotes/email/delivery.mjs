// Provider acceptance, not inbox delivery. No mailto fallback.
export async function deliverQuoteEmail({fetcher=fetch,apiKey,from,to,subject,text,html,replyTo,idempotencyKey,markSent,recordUsage}){
 if(!apiKey||!from)throw Error("El proveedor de correo del hotel no está configurado.")
 const response=await fetcher("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json","Idempotency-Key":idempotencyKey},body:JSON.stringify({from,to:[to],subject,text,html,reply_to:replyTo||undefined}),signal:AbortSignal.timeout(20000)})
 const data=await response.json().catch(()=>({}))
 if(!response.ok||typeof data.id!=="string"||!data.id)throw Error("El proveedor no confirmó el envío del correo.")
 let statusSaved=false
 try{statusSaved=await markSent()===true}catch{}
 try{await recordUsage(data.id)}catch{}
 return{sent:true,statusSaved,id:data.id}
}
