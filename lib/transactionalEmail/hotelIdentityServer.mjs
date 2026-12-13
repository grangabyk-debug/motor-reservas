import{createHmac,timingSafeEqual}from"node:crypto"
import{cleanEmail,validPropertyId,normalizeHotelIdentity,previewHotelIdentity,HOTEL_MAIL_DOMAIN,mailName}from"./hotelIdentity.mjs"
const signature=(secret,data)=>createHmac("sha256",secret).update("hl-hotel-mail-v1:"+data).digest("hex")
export function makeReplyProof(secret,propertyId,user){
 if(!secret||!validPropertyId(propertyId)||!user?.email_confirmed_at||!cleanEmail(user.email)||!validPropertyId(user.id))throw Error("El correo de la cuenta no está confirmado.")
 const payload=Buffer.from(JSON.stringify({propertyId,userId:user.id,email:cleanEmail(user.email)})).toString("base64url")
 return payload+"."+signature(secret,payload)
}
export function readReplyProof(secret,propertyId,identity){
 const cfg=normalizeHotelIdentity(identity)
 try{const [data,sig,extra]=cfg.proof.split(".");if(extra||!secret||!data||!/^[0-9a-f]{64}$/.test(sig))return null
 if(!timingSafeEqual(Buffer.from(sig,"hex"),Buffer.from(signature(secret,data),"hex")))return null
 const p=JSON.parse(Buffer.from(data,"base64url").toString("utf8"))
 return p.propertyId===propertyId&&p.email===cfg.reply_to&&validPropertyId(p.userId)?p:null
 }catch{return null}
}
export async function isAuthorizedMailbox(client,propertyId,user){
 if(!user?.email_confirmed_at||!cleanEmail(user.email))return false
 const [p,m]=await Promise.all([client.from("properties").select("owner_id").eq("id",propertyId).maybeSingle(),client.from("property_members").select("role").eq("property_id",propertyId).eq("user_id",user.id).maybeSingle()])
 return !p.error&&!!p.data&&(p.data.owner_id===user.id||(!m.error&&["owner","manager","admin"].includes(m.data?.role)))
}
export async function resolveHotelMail({admin,secret,propertyId,hotel,identity,configuredFrom,legacyReply}){
 const cfg=normalizeHotelIdentity(identity),preview=previewHotelIdentity(propertyId,hotel,cfg)
 const fromAddress=String(configuredFrom||"").match(/<([^<>]+)>/)?.[1]||String(configuredFrom||"").trim()
 if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(fromAddress))throw Error("Proveedor de correo no configurado.")
 if(!cfg.mode)return {from:mailName(hotel)+" <"+fromAddress+">",address:fromAddress,replyTo:cleanEmail(legacyReply)||undefined,color:cfg.color}
 const proof=readReplyProof(secret,propertyId,cfg)
 if(!proof||!admin)throw Error("Confirmá el correo de respuesta en Configuración.")
 const {data,error}=await admin.auth.admin.getUserById(proof.userId)
 if(error||cleanEmail(data?.user?.email)!==proof.email||!await isAuthorizedMailbox(admin,propertyId,data.user))throw Error("El correo de respuesta necesita una nueva confirmación.")
 if(!fromAddress.toLowerCase().endsWith("@"+HOTEL_MAIL_DOMAIN))throw Error("Dominio de correo del PMS no configurado.")
 return {from:preview.name+" <"+preview.address+">",address:preview.address,replyTo:proof.email,color:cfg.color}
}
