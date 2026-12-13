export const STARTER_GUEST_EMAIL_LIMIT=1000
export const EXTRA_EMAIL_BLOCK=100
export const PROPOSED_EXTRA_BLOCK_ARS=500
export function estimateExtra(used,blockPrice=PROPOSED_EXTRA_BLOCK_ARS){
 if(!Number.isSafeInteger(used)||used<0||!Number.isSafeInteger(blockPrice)||blockPrice<0)throw Error("invalid usage")
 const extra=Math.max(0,used-STARTER_GUEST_EMAIL_LIMIT),blocks=Math.ceil(extra/EXTRA_EMAIL_BLOCK)
 return {extra,blocks,estimatedArs:blocks*blockPrice}
}
export async function guestQuota(admin,propertyId){
 if(!admin||!propertyId)throw Error("No pudimos verificar el consumo.")
 const {data,error}=await admin.rpc("hl_guest_email_quota",{p_property_id:propertyId})
 if(error||!data||!Number.isSafeInteger(data.used)||data.used<0||data.limit!==STARTER_GUEST_EMAIL_LIMIT)throw Error("No pudimos verificar el consumo.")
 return {...data,...estimateExtra(data.used)}
}
export async function recordGuestEmail(admin,propertyId,providerId){
 if(!admin||!propertyId||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(providerId||""))))return false
 try{const {data,error}=await admin.rpc("hl_guest_email_record",{p_property_id:propertyId,p_provider_id:providerId});return !error&&data===true}catch{return false}
}
