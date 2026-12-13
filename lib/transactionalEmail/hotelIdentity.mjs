export const HOTEL_MAIL_DOMAIN="mail.habitacionllena.com"
export const HOTEL_MAIL_DEFAULT="notificaciones@"+HOTEL_MAIL_DOMAIN
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const validPropertyId=id=>uuid.test(String(id||""))
export const cleanEmail=v=>{const s=String(v||"").trim().toLowerCase();return s.length<=254&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(s)&&!s.endsWith("@"+HOTEL_MAIL_DOMAIN)?s:""}
export const mailName=(v)=>String(v||"").replace(/[\x00-\x1f\x7f<>"\\,;:]/g," ").trim().slice(0,100)||"Hotel"
export const normalizeColor=v=>/^#[0-9a-f]{6}$/i.test(String(v||""))?String(v).toLowerCase():"#19283e"
export function hotelAlias(propertyId,label){
 if(!validPropertyId(propertyId))return ""
 const prefix=String(label||"hotel").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,24).replace(/-+$/,"")||"hotel"
 return prefix+"-"+propertyId.toLowerCase().replaceAll("-","")+"@"+HOTEL_MAIL_DOMAIN
}
export function normalizeHotelIdentity(v={}){
 return {mode:v?.mode==="personal"?"personal":v?.mode==="shared"?"shared":"",label:String(v?.label||"").trim().slice(0,60),color:normalizeColor(v?.color),reply_to:cleanEmail(v?.reply_to),proof:typeof v?.proof==="string"&&v.proof.length<=1024?v.proof:""}
}
export function previewHotelIdentity(propertyId,name,identity){
 const cfg=normalizeHotelIdentity(identity)
 return {name:mailName(name),address:cfg.mode==="personal"?hotelAlias(propertyId,cfg.label||name):HOTEL_MAIL_DEFAULT,replyTo:cfg.reply_to,color:cfg.color}
}
export function hotelLogoUrl(propertyId,engine){
 const path=String(engine?.logo_url||"")
 if(!engine?.enabled||engine.property_id!==propertyId||!validPropertyId(propertyId))return ""
 const prefix="/api/public/booking-media/"+propertyId+"/"
 if(!path.startsWith(prefix)||!/^direct-logo_url-[0-9a-f-]{36}\.(png|jpg|webp)$/i.test(path.slice(prefix.length)))return ""
 return "https://www.habitacionllena.com"+path
}
