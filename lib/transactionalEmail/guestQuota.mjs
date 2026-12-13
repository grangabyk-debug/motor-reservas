export const STARTER_GUEST_EMAIL_LIMIT=1000
export async function guestQuota(admin,propertyId,consume=false){
 if(!admin||!propertyId)throw Error("No pudimos verificar el cupo de correos.")
 const {data,error}=await admin.rpc("hl_guest_email_quota",{p_property_id:propertyId,p_consume:consume})
 if(error||!data||typeof data.allowed!=="boolean"||!Number.isInteger(data.used)||data.used<0||data.used>STARTER_GUEST_EMAIL_LIMIT||data.limit!==STARTER_GUEST_EMAIL_LIMIT)throw Error("No pudimos verificar el cupo de correos.")
 return data
}
