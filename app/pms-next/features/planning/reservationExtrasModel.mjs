export const EXTRA_MODES={per_stay:"Por estadía",per_night:"Por noche",per_unit:"Por unidad",per_person:"Por persona",per_person_night:"Por persona/noche"}
export const EXTRA_CATEGORIES={parking:"Cochera",pet:"Mascotas",extra:"Extra",service:"Servicio",fee:"Cargo"}
const round=n=>Math.round((n+Number.EPSILON)*100)/100
// PostgreSQL numeric rounds at the commercial unit, before quantity and nights.
// Use decimal ratios so a half cent cannot fall below the cutoff in binary.
function ratio(value){
 const [mantissa,exponent="0"]=String(Number(value)).split("e")
 const [whole,fraction=""]=mantissa.split(".")
 const scale=fraction.length-Number(exponent)
 return [BigInt(whole+fraction)*10n**BigInt(Math.max(0,-scale)),10n**BigInt(Math.max(0,scale))]
}
const nearest=(a,b)=>(a+b/2n)/b
export function catalogAmounts(amount,quantity,nights,vatRate){
 const [price,scale]=ratio(amount),[vat,denom]=ratio(vatRate)
 const factor=100n*denom+vat
 const cents=nearest(price*factor,scale*denom)
 const gross=cents*BigInt(quantity)*BigInt(nights)
 if(gross>BigInt(Number.MAX_SAFE_INTEGER))throw Error("Importe fuera de rango.")
 const base=nearest(gross*100n*denom,factor)
 return {unit:Number(cents)/100,net:Number(base)/100,tax:Number(gross-base)/100,total:Number(gross)/100}
}
export function eligibleExtra(row){return !!row&&!!row.id&&row.active===true&&Object.hasOwn(EXTRA_MODES,row.charge_mode)&&Object.hasOwn(EXTRA_CATEGORIES,row.category)&&Number.isFinite(Number(row.amount))&&Number(row.amount)>0}
export function extraQuote(lines=[],nights,vatRate=0){
 if(!Array.isArray(lines)||lines.length>30||new Set(lines.map(l=>String(l.id))).size!==lines.length)throw Error("Revisá los productos seleccionados.")
 if(!Number.isSafeInteger(nights)||nights<1||nights>365||!Number.isFinite(vatRate)||vatRate<0)throw Error("Revisá fechas e impuestos.")
 const rows=lines.map(l=>{
  const qty=Number(l.quantity),amount=Number(l.amount)
  if(!eligibleExtra(l)||!Number.isSafeInteger(qty)||qty<1||qty>999)throw Error("Cantidad o servicio adicional inválido.")
  const timed=l.charge_mode==="per_night"||l.charge_mode==="per_person_night",factor=timed?nights:1
  return {...l,quantity:qty,factor,...catalogAmounts(amount,qty,factor,vatRate)}
 })
 return {rows,lines:rows.map(l=>({catalog_id:l.id,quantity:l.quantity})),net:round(rows.reduce((s,l)=>s+l.net,0)),tax:round(rows.reduce((s,l)=>s+l.tax,0)),total:round(rows.reduce((s,l)=>s+l.total,0))}
}
export const extrasAllowed=(draft,roomCount)=>!draft.quoteId&&roomCount>=1&&roomCount<=5&&["confirmada","pendiente"].includes(draft.status||"confirmada")
export const extraMatches=(line,row)=>eligibleExtra(row)&&String(row.id)===String(line.id)&&Number(row.amount)===Number(line.amount)&&row.charge_mode===line.charge_mode&&row.category===line.category
