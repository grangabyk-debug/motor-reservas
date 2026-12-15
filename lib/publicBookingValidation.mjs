export function bookingContactIssues(input={}){
 const name=typeof input.name==="string"?input.name.trim():"",email=typeof input.email==="string"?input.email.trim():"",phone=typeof input.phone==="string"?input.phone.trim():"",digits=phone.replace(/[^0-9]/g,""),issues={}
 if(name.length<3||name.length>160||name.split(/\s+/).filter(word=>/\p{L}/u.test(word)).length<2)issues.name="Ingresá el nombre y apellido del titular."
 if(email.length>180||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))issues.email="Ingresá un email válido."
 if(phone.length>80||!/^\+?[0-9().\s-]+$/.test(phone)||digits.length<7||digits.length>15)issues.phone="Ingresá un teléfono válido con código de área."
 return issues
}
export function bookingReady(input,accepted){return accepted===true&&Object.keys(bookingContactIssues(input)).length===0}
export function paymentAtPropertyAvailable(engine){return engine?.payment_mode==="at_property"&&engine?.default_cancellation_policy?.prepayment_required!==true}

export function bookingQuotePayload(room,currency){
 const amount=room?.total,code=String(currency||"").trim()
 if(amount===null||amount===undefined||amount===""||!["number","string"].includes(typeof amount)||!Number.isFinite(Number(amount))||Number(amount)<0||Number(amount)>999999999999||Math.abs(Number(amount)*100-Math.round(Number(amount)*100))>0.001||!(/^[A-Z]{3}$/.test(code)))return null
 return{expected_total:Math.round(Number(amount)*100)/100,expected_currency:code}
}
