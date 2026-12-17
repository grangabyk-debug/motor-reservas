// The aliases are display choices for manual reservation payments only.
export const MANUAL_PAYMENT_METHODS=Object.freeze(["Efectivo","Transferencia bancaria","Tarjeta de débito","Tarjeta de crédito","Billetera virtual / QR","Cuenta corriente","Voucher / Agencia","Cheque","Otro"])
export const RECEIPT_METHODS=Object.freeze(MANUAL_PAYMENT_METHODS.slice(0,5))
export const aliasKey=x=>String(x??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
export function validatePaymentAliases(raw){
 if(raw===undefined)return []
 if(!Array.isArray(raw)||raw.length>50)throw Error("Catálogo de medios personalizados inválido.")
 const seen=new Set(MANUAL_PAYMENT_METHODS.map(aliasKey))
 return raw.map(x=>{const label=typeof x?.label==="string"?x.label.trim():"",base=x?.base
  if(!label||label.length>80||/[\r\n\t]/.test(label)||seen.has(aliasKey(label))||!RECEIPT_METHODS.includes(base)||typeof x.active!=="boolean")throw Error("Revisá el nombre, estado y clasificación del medio de pago. No se admiten duplicados.")
  seen.add(aliasKey(label));return{label,base,active:x.active}
 })
}
export function paymentChoices(raw,receiptsOnly){
 const base=receiptsOnly?RECEIPT_METHODS:MANUAL_PAYMENT_METHODS
 return [...base.map(label=>({label,base:label})),...validatePaymentAliases(raw).filter(a=>a.active)]
}
export function resolvePaymentChoice(choices,label){return choices.find(c=>c.label===label)?.base||null}
export function distinctPaymentBases(choices,parts){const values=parts.map(p=>resolvePaymentChoice(choices,p.method));return values.every(Boolean)&&new Set(values).size===parts.length}
export function aliasPaymentNote(label,base){return label!==base?"Medio personalizado: "+label:null}
