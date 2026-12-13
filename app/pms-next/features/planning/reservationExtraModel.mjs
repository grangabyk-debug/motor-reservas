export const EXTRA_MODES=Object.freeze({per_stay:"Por estadía",per_night:"Por noche",per_unit:"Por unidad",per_person:"Por persona",per_person_night:"Por persona/noche"})
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function calculateReservationExtras(rows,nights){
 if(!Array.isArray(rows)||rows.length>30||!Number.isInteger(nights)||nights<1)throw Error("Revisá los servicios seleccionados.")
 const seen=new Set();let cents=0
 for(const row of rows){const id=String(row?.id||""),qty=row?.quantity,price=row?.unitPrice,mode=row?.mode
 if(!uuid.test(id)||seen.has(id)||!Number.isInteger(qty)||qty<1||qty>99||!Number.isFinite(price)||price<0||price>100000000||!Object.hasOwn(EXTRA_MODES,mode))throw Error("Revisá las cantidades y tarifas de los extras.")
 seen.add(id);const factor=mode==="per_night"||mode==="per_person_night"?nights:1
 cents+=Math.round(price*qty*factor*100)
 if(!Number.isSafeInteger(cents))throw Error("Importe de extras inválido.")
 }
 return cents/100
}
export function extraSelectionIssue(draft,nights){
 const rows=draft?.selectedExtras||[]
 if(!rows.length)return ""
 if(draft.quoteId)return "Los extras de un presupuesto convertido se agregan después de crear la reserva."
 if((draft.roomIds?.length||1)>1)return "En reservas de varias habitaciones, asigná los extras al folio correspondiente después de crearla."
 try{calculateReservationExtras(rows,nights);return ""}catch(e){return e.message}
}
