import{cleanEmail}from"./hotelIdentity.mjs"
const clip=(v,n)=>String(v??"").replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,n)
export const contactPhone=v=>{const s=clip(v,70);return /^[+]?[\d ()-]+$/.test(s)&&s.replace(/\D/g,"").length>=6&&s.replace(/\D/g,"").length<=15?s:""}
export const contactWhatsApp=v=>{const s=clip(v,70),digits=s.replace(/\D/g,"");return /^\+[1-9][\d ()-]+$/.test(s)&&digits.length>=8&&digits.length<=15?"+"+digits:""}
export function normalizeGuestContact(value={}){
 return {email:cleanEmail(value?.email),phone:contactPhone(value?.phone),whatsapp:contactWhatsApp(value?.whatsapp)}
}
// Only public business contacts and property-specific verified/legacy reply addresses.
// Never use the platform sender or a global fallback mailbox as guest contact.
export function resolveGuestContact({settings={},engine={},city="",replyTo=""}={}){
 const cfg=settings.guest_emails||{},contact=normalizeGuestContact(cfg.contact)
 return {email:contact.email||cleanEmail(engine?.contact_email)||cleanEmail(replyTo),
 phone:contact.phone||contactPhone(engine?.contact_phone),
 whatsapp:contact.whatsapp,address:clip(cfg.address,300),city:clip(city,200)}
}
export function contactActions(c={}){
 const a=[],email=cleanEmail(c.email),phone=contactPhone(c.phone),wa=contactWhatsApp(c.whatsapp)
 if(wa)a.push({label:"Enviar mensaje por WhatsApp",href:"https://wa.me/"+wa.slice(1),primary:true})
 if(email)a.push({label:"Escribir al hotel",href:"mailto:"+encodeURIComponent(email),primary:!wa})
 if(phone)a.push({label:"Llamar al hotel",href:"tel:"+phone.replace(/[ ()-]/g,""),primary:!wa&&!email})
 return a
}
export function contactLines(c={}){
 return [cleanEmail(c.email)&&"Email: "+cleanEmail(c.email),contactPhone(c.phone)&&"Teléfono: "+contactPhone(c.phone),contactWhatsApp(c.whatsapp)&&"WhatsApp: "+contactWhatsApp(c.whatsapp),clip(c.address,300)&&"Dirección: "+clip(c.address,300),clip(c.city,200)&&"Ciudad: "+clip(c.city,200)].filter(Boolean)
}
export function withGuestContact(text,c){
 const lines=contactLines(c),wa=contactWhatsApp(c?.whatsapp)
 return lines.length?String(text??"")+"\n\nContacto del alojamiento\n"+lines.join("\n")+(wa?"\nhttps://wa.me/"+wa.slice(1):""):String(text??"")
}
