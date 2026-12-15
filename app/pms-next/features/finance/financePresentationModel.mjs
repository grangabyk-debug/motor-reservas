const number=v=>Number.isFinite(Number(v))?Number(v):0
const code=v=>String(v||"ARS").trim().toUpperCase()||"ARS"
export function financialTotals(reservations,payments){
 const out=new Map(),get=c=>{const key=code(c);if(!out.has(key))out.set(key,{currency:key,booked:0,collected:0});return out.get(key)}
 for(const r of reservations){if(r.no_show||["cancelada","fusionada","no_show","borrador","presupuesto"].includes(r.estado))continue;get(r.moneda).booked+=number(r.precio_total)}
 for(const p of payments){if(p.estado!=="confirmado")continue;get(p.moneda).collected+=Math.max(0,number(p.monto)-number(p.refunded_amount))}
 return [...out.values()].sort((a,b)=>a.currency.localeCompare(b.currency))
}
export function filterCashMovements(rows,{currency="all",direction="all",method="all",query=""}={},reservations=new Map(),group=x=>x){
 const q=String(query).trim().toLowerCase()
 return rows.filter(r=>{const reservation=reservations.get(Number(r.reservation_id));return(currency==="all"||r.currency===currency)&&(direction==="all"||r.direction===direction)&&(method==="all"||group(r.method)===method)&&(!q||[r.concept,r.reference,r.method,reservation?.numero_reserva,reservation?.nombre_huesped].some(x=>String(x||"").toLowerCase().includes(q)))})
}
export function cashMovementTotals(rows){
 const out=new Map()
 for(const row of rows){const c=code(row.currency),s=out.get(c)||{currency:c,income:0,expense:0};s[row.direction==="out"?"expense":"income"]+=number(row.amount);out.set(c,s)}
 return [...out.values()].sort((a,b)=>a.currency.localeCompare(b.currency))
}
