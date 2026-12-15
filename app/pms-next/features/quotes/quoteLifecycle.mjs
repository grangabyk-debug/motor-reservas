// Calendar-day validity; arrival is inclusive, not checkout.
export function quoteToday(timezone="America/Argentina/Buenos_Aires",now=new Date()){
 try{const p=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);return ["year","month","day"].map(k=>p.find(x=>x.type===k)?.value).join("-")}
 catch{return quoteToday("America/Argentina/Buenos_Aires",now)}
}
const addCalendarDays=(iso,days)=>{const d=new Date(iso+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
export const QUOTE_VALIDITY_OPTIONS=Object.freeze([15,30,60,90])
export const quoteValidityDays=(value,fallback=15)=>QUOTE_VALIDITY_OPTIONS.includes(Number(value))?Number(value):fallback
export const quoteDefaultDays=settings=>({ARS:quoteValidityDays(settings?.quote_validity_days),USD:quoteValidityDays(settings?.quote_validity_days_usd,30)})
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
export function normalizeQuoteWhatsApp(phone){
 const raw=String(phone||"").trim()
 if(!raw||!/^[+\d ()-]+$/.test(raw))return ""
 let digits=raw.replace(/\D/g,"")
 if(raw.startsWith("00"))digits=digits.slice(2)
 // Already international, or explicit Argentine mobile prefix.
 if(!raw.startsWith("+")&&!raw.startsWith("00")&&!/^549\d{10}$/.test(digits))return ""
 if(!/^[1-9]\d{7,14}$/.test(digits))return ""
 if(digits.startsWith("54")&&!/^54(?:9\d{10}|\d{10})$/.test(digits))return ""
 return digits
}
export function quoteWhatsAppLink(phone,text,{desktop=false}={}){
 const digits=normalizeQuoteWhatsApp(phone),message=encodeURIComponent(String(text||""))
 if(phone&&!digits)return null
 if(desktop)return "https://web.whatsapp.com/send?"+(digits?"phone="+digits+"&":"")+"text="+message
 return "https://wa.me/"+(digits?digits:"")+"?text="+message
}

// A local Argentine number is offered for confirmation, not used silently.
// The operator can select another country / enter an international number.
export function quoteWhatsAppDraft(phone){
 const raw=String(phone||"").trim(),normalized=normalizeQuoteWhatsApp(raw)
 if(normalized)return {mode:"international",number:"+"+normalized}
 const local=raw.replace(/[ ()-]/g,"")
 if(/^011(?:15)?\d{8}$/.test(local))return {mode:"ar",number:"11"+local.slice(-8)}
 if(/^11\d{8}$/.test(local))return {mode:"ar",number:local}
 return {mode:"ar",number:""}
}
export function quoteWhatsAppRecipient(mode,number){
 const raw=String(number||"").trim()
 if(mode==="international")return normalizeQuoteWhatsApp(raw)
 if(mode!=="ar"||!/^[\d ()-]+$/.test(raw))return ""
 let digits=raw.replace(/\D/g,"")
 if(/^011(?:15)?\d{8}$/.test(digits))digits="11"+digits.slice(-8)
 else if(/^0[1-3]\d{9}$/.test(digits))digits=digits.slice(1)
 return /^[1-3]\d{9}$/.test(digits)?"549"+digits:""
}
