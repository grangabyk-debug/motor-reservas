// Quotes use the property's master calendar and a fixed FX snapshot per draft.
export const quoteCurrency=value=>value==="USD"?"USD":"ARS"
export function quoteFx(settings={}){
 const p=settings.pricing||{},rate=Number(p.manual_usd_ars)
 return {base:quoteCurrency(p.rate_currency||settings.preferences?.currency),mode:p.fx_mode==="manual"?"manual":"automatic",manualRate:Number.isFinite(rate)&&rate>0?rate:null,asOf:p.manual_updated_at||null}
}
export function conversionRate(from,to,fx){
 if(from===to)return 1
 const rate=Number(fx?.rate)
 if(!Number.isFinite(rate)||rate<=0)return null
 return from==="USD"?rate:1/rate
}
const cents=n=>Math.round((n+Number.EPSILON)*100)/100
export function quoteLinesFor(types,selection,nights,taxes,from,to,fx){
 const factor=conversionRate(from,to,fx)
 if(factor===null)throw Error("No hay una cotización USD/ARS disponible.")
 const vat=taxes.enabled?Math.max(0,Number(taxes.vat_rate)||0):0,multiplier=1+vat/100
 return types.flatMap(type=>{
  const qty=Number(selection[type.name])||0;if(!qty)return[]
  const rooms=type.freeRooms.slice(0,qty);if(rooms.length!==qty)throw Error("Cambió la disponibilidad de "+type.name)
  // unit_price has two decimal places in the DB. Lock the exact commercial
  // unit price first and derive net nightly from it, to avoid drift at conversion.
  const unit=cents(rooms.reduce((n,r)=>n+Number(r.quoteRate)*nights,0)*factor*multiplier/qty)
  return [{category:"room",description:type.name,quantity:qty,unit_price:unit,sort_order:0,metadata:{room_type:type.name,nights,nightly_rate:unit/multiplier/nights,nightly_rate_final:unit/nights,vat_rate:vat,tax_included:Boolean(vat),base_currency:from,quote_currency:to,fx_rate:from===to?null:Number(fx.rate),fx_source:from===to?null:fx.source||null,fx_as_of:from===to?null:fx.asOf||null}}]
 })
}
export const quoteLineTotal=lines=>cents(lines.reduce((n,l)=>n+Number(l.quantity)*Number(l.unit_price),0))
export function quoteCurrencyDraft(draft,target,defaults,today,limit){
 const currency=quoteCurrency(target),days=defaults[currency]??(currency==="USD"?30:15)
 return {...draft,currency,validityDays:days,validUntil:limit(draft.start,days,today)}
}
