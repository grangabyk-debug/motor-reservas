// Monetary snapshots from the folio are already net, tax and gross. Never re-tax them.
export const cents=value=>Math.round((Number(value)||0)*100)/100
const numeric=value=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value))
export function lineAmounts(line){
 if(line.folio_item_id&&line.snapshot){
  const {subtotal,tax,total}=line.snapshot
  return {subtotal:cents(subtotal),tax:cents(tax),total:cents(total)}
 }
 const subtotal=cents(Math.max(0,Number(line.quantity)||0)*(Number(line.unit_price)||0)),tax=cents(subtotal*Math.max(0,Number(line.tax_rate)||0)/100)
 return {subtotal,tax,total:cents(subtotal+tax)}
}
export function folioInvoiceLine(row,label="Cargo"){
 const quantity=Math.max(.0001,Number(row.quantity)||1),rate=Math.max(0,Number(row.tax_rate)||0)
 const subtotal=numeric(row.subtotal)?cents(row.subtotal):numeric(row.total)?cents(Number(row.total)/(1+rate/100)):cents(quantity*(Number(row.unit_price)||0))
 const tax=numeric(row.tax)?cents(row.tax):cents(subtotal*rate/100),total=numeric(row.total)?cents(row.total):cents(subtotal+tax)
 return {folio_item_id:row.id,description:row.description||label,detail:row.detail||null,service_date:row.service_date||null,source_type:row.source_type,quantity,unit_price:subtotal/quantity,tax_rate:rate,snapshot:{subtotal,tax,total}}
}
export function invoiceAmounts(lines){
 return lines.reduce((sum,line)=>{const a=lineAmounts(line);return {subtotal:cents(sum.subtotal+a.subtotal),tax:cents(sum.tax+a.tax),total:cents(sum.total+a.total)}},{subtotal:0,tax:0,total:0})
}
export function defaultInvoiceTax(reservation,config){
 if(typeof reservation?.impuestos_desglosados==="boolean")return reservation.impuestos_desglosados?Math.max(0,Number(reservation.iva_porcentaje)||0):0
 return config?.enabled?Math.max(0,Number(config.rate)||0):0
}
