// Export uses actual folio ledger amounts and held deposits, never exchange-rate estimates.
const money=n=>{const v=Number(n);if(n==null||!Number.isFinite(v))throw Error("Importe contable no disponible.");return Math.round(v*100)}
const currency=v=>{const s=String(v||"").toUpperCase();if(!/^[A-Z]{3}$/.test(s))throw Error("Moneda contable no disponible.");return s}
export function exportFinanceModel(reservations,{folios,items,allocations,deposits}){
 const ids=new Set(reservations.map(r=>String(r.id))), byId=new Map(), currencies=new Set(reservations.map(r=>currency(r.moneda)))
 const result=id=>{id=String(id);if(!ids.has(id))throw Error("Movimiento fuera de la selección.");if(!byId.has(id))byId.set(id,{folios:new Map(),deposits:new Map()});return byId.get(id)}
 const fm=new Map()
 for(const f of folios){const cur=currency(f.currency),r=result(f.reservation_id);currencies.add(cur);fm.set(String(f.id),{r,cur,id:String(f.reservation_id)});if(!r.folios.has(cur))r.folios.set(cur,0)}
 const add=(row,amount)=>{const f=fm.get(String(row.folio_id));if(!f||f.id!==String(row.reservation_id)||currency(row.currency)!==f.cur)throw Error("Existe un movimiento de folio sin conciliación de moneda o reserva.");f.r.folios.set(f.cur,f.r.folios.get(f.cur)+money(amount))}
 for(const i of items)if(i.status==="active")add(i,i.total)
 for(const a of allocations)add(a,-money(a.amount)/100)
 for(const d of deposits)if(d.status==="held"){const r=result(d.reserva_id),cur=currency(d.currency);currencies.add(cur);r.deposits.set(cur,(r.deposits.get(cur)||0)+money(d.amount))}
 return {byId,currencies:[...currencies].sort()}
}
export function financialExportValue(model,id,key,cur){
 const entry=model.byId.get(String(id))
 if(key==="folioBalance")return entry?.folios.has(cur)?entry.folios.get(cur)/100:""
 if(key==="heldDeposit")return (entry?.deposits.get(cur)||0)/100
 return ""
}
export function financialExportColumns(selected,model){
 const currencies=model.currencies
 return selected.flatMap(k=>k==="folioBalance"||k==="heldDeposit"?currencies.map(cur=>({key:k,currency:cur,label:(k==="folioBalance"?"Saldo de folios":"Depósitos retenidos")+" ("+cur+")"})):[{key:k}])
}
