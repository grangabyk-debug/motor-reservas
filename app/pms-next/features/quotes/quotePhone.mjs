import{normalizeQuoteWhatsApp,quoteWhatsAppRecipient}from"./quoteLifecycle.mjs"
export const QUOTE_PHONE_COUNTRIES=Object.freeze([
 ["ar","Argentina","54"],["uy","Uruguay","598"],["br","Brasil","55"],["cl","Chile","56"],["py","Paraguay","595"],["bo","Bolivia","591"],["pe","Perú","51"],["co","Colombia","57"],["ec","Ecuador","593"],["ve","Venezuela","58"],["mx","México","52"],["us","Estados Unidos / Canadá","1"],["es","España","34"],["it","Italia","39"],["fr","Francia","33"],["de","Alemania","49"],["gb","Reino Unido","44"],["pt","Portugal","351"],["other","Otro país",""]
])
export function quotePhonePrefix(country,custom=""){
 if(country==="ar")return "+54 9"
 const digits=country==="other"?String(custom||"").trim().replace(/^\+/,""):QUOTE_PHONE_COUNTRIES.find(c=>c[0]===country)?.[2]
 return /^[1-9]\d{0,2}$/.test(digits||"")?"+"+digits:""
}
export function quotePhoneValue(country,number,custom=""){
 const raw=String(number||"").trim();if(!raw)return ""
 const prefix=quotePhonePrefix(country,custom);if(!prefix||!/^[+\d ()-]+$/.test(raw))return ""
 if(country==="ar"){
  let digits=raw.replace(/\D/g,"")
  if(raw.startsWith("00"))digits=digits.slice(2)
  if(/^549[1-3]\d{9}$/.test(digits))return "+"+digits
  if(/^54[1-3]\d{9}$/.test(digits))return "+549"+digits.slice(2)
  const local=quoteWhatsAppRecipient("ar",raw)
  return local?"+"+local:""
 }
 const code=prefix.slice(1),digits=raw.replace(/\D/g,"")
 if(raw.startsWith("+")||raw.startsWith("00")){
  const normalized=normalizeQuoteWhatsApp(raw)
  return normalized&&normalized.startsWith(code)&&normalized.length-code.length>=6?"+"+normalized:""
 }
 const normalized=normalizeQuoteWhatsApp(prefix+digits)
 return normalized&&digits.length>=6?"+"+normalized:""
}
