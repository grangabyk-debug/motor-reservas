export function subscriptionPreview({amount,currency,cycle,extraArs=0}){
 if(currency!=="ARS"||cycle!=="monthly")throw Error("El piloto sólo admite suscripciones mensuales en ARS.")
 if(typeof amount!=="number"||!Number.isFinite(amount)||amount<=0||!Number.isSafeInteger(Math.round(amount*100))||Math.abs(amount*100-Math.round(amount*100))>0.00001)throw Error("Importe contratado inválido.")
 if(!Number.isSafeInteger(extraArs)||extraArs<0)throw Error("Excedente inválido.")
 const baseCents=Math.round(amount*100),extraCents=extraArs*100
 if(!Number.isSafeInteger(baseCents+extraCents))throw Error("Importe fuera de rango.")
 return{currency:"ARS",recurringCents:baseCents,extraCents,totalEstimateCents:baseCents+extraCents,chargeEnabled:false}
}
