const cents=value=>Math.round(Number(value)*100)
export const currencyText=(value,code)=>code+" "+Number(value).toLocaleString("es-AR",{minimumFractionDigits:2,maximumFractionDigits:2})
export const dateText=value=>value?.split("-").reverse().join("/")||"—"
export function advanceStatus(data){
 const {active,amount,covered,available,same_currency,due,today,arrival}=data
 const pending=active&&same_currency?Math.max(0,cents(amount)-cents(covered))/100:0
 const review=active&&(!same_currency||due>arrival||cents(pending)>cents(available))
 const expired=active&&pending>0&&due<today
 const label=!active?"Sin solicitar":review?"Revisar":!pending?"Cubierta":expired?"Vencida":covered>0?"Parcial":"Pendiente"
 return {label,pending,expired,review}
}
export function advanceDraft(data){
 const useExisting=data.active&&data.same_currency
 const percent=Number(data.percent)
 const suggested=!useExisting&&percent>0&&percent<=100
 const date=new Date(data.today+"T12:00:00Z")
 date.setUTCDate(date.getUTCDate()+1)
 const tomorrow=date.toISOString().slice(0,10)
 return {mode:suggested?"percent":"fixed",value:useExisting?String(data.amount):suggested?String(percent):"",
  due:useExisting&&data.due>=data.today&&data.due<=data.arrival?data.due:tomorrow<data.arrival?tomorrow:data.arrival}
}
export function calculateAdvance(data,draft){
 const raw=String(draft.value).trim().replace(",",".")
 const number=/^\d+(?:\.\d{1,2})?$/.test(raw)?Number(raw):0
 const byPercent=draft.mode==="percent"
 const amount=byPercent?Math.round(cents(data.total)*cents(number)/10000):cents(number)
 const missing=amount-cents(data.covered)
 const error=!data.eligible?"Esta reserva no admite anticipos.":
  !number||(byPercent&&number>100)?"Ingresá un importe o porcentaje válido.":
  missing<=0?"El alojamiento ya tiene acreditado ese importe.":
  missing>cents(data.available)?"El importe supera el saldo disponible del alojamiento.":
  !draft.due||draft.due<data.today||draft.due>data.arrival?"Elegí una fecha entre hoy y el ingreso.":""
 return {error,amount:amount/100,missing:missing/100}
}
export function singleLodgingFolio(folios,items,currency){
 const ids=new Set(items.filter(i=>i.status==="active"&&i.source_type==="lodging"&&i.currency===currency&&i.total>0).map(i=>i.folio_id))
 if(ids.size!==1)return null
 return folios.find(f=>ids.has(f.id)&&f.status==="open"&&f.payer_type==="guest"&&f.currency===currency)?.id||null
}
