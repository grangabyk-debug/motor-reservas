// Calendar-day validity; arrival is inclusive, not checkout.
export function quoteToday(timezone="America/Argentina/Buenos_Aires",now=new Date()){
 try{const p=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);return ["year","month","day"].map(k=>p.find(x=>x.type===k)?.value).join("-")}
 catch{return quoteToday("America/Argentina/Buenos_Aires",now)}
}
const addCalendarDays=(iso,days)=>{const d=new Date(iso+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
export const QUOTE_VALIDITY_OPTIONS=Object.freeze([15,30,60,90])
export const quoteValidityDays=value=>QUOTE_VALIDITY_OPTIONS.includes(Number(value))?Number(value):15
export function quoteValidityLimit(arrival,days,today=quoteToday()){
 if(!arrival)return ""
 const limit=addCalendarDays(today,quoteValidityDays(days));return arrival<limit?arrival:limit
}
export function adjustedQuoteValidity(previous,arrival,today=quoteToday()){
 const next=quoteValidityLimit(arrival,previous.validityDays,today),old=quoteValidityLimit(previous.start,previous.validityDays,today),chosen=previous.validUntil
 return chosen&&chosen<old&&chosen>=today&&chosen<next?chosen:next
}
// Existing documents keep their earlier expiry, but an active stay quote cannot outlive arrival.
export function effectiveQuoteExpiry(quote,arrival){
 const saved=quote?.valid_until||""
 if(["draft","sent"].includes(quote?.status)&&arrival)return saved&&saved<arrival?saved:arrival
 return saved
}
export function quoteStatus(quote,today=quoteToday(),arrival=null){
 const expiry=effectiveQuoteExpiry(quote,arrival)
 return ["draft","sent"].includes(quote?.status)&&expiry&&expiry<today?"expired":quote?.status
}
export function validQuoteExpiry(value,arrival,days,today=quoteToday()){
 return Boolean(value&&arrival&&value>=today&&value<=quoteValidityLimit(arrival,days,today))
}
export function formatQuoteExpiry(value){return /^\d{4}-\d{2}-\d{2}$/.test(value||"")?value.split("-").reverse().join("/"):"—"}
export const validQuoteEmail=value=>/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(value||"").trim())
export function quoteWhatsAppLink(phone,text){
 const digits=String(phone||"").replace(/\D/g,"")
 return (digits?"https://wa.me/"+digits+"?text=":"https://api.whatsapp.com/send?text=")+encodeURIComponent(text)
}
