// Projection only: preserve exact allocated amounts and currencies, never mutate ledger.
export function folioTransactions(items,allocations,payments){
 const byId=new Map(payments.map(p=>[String(p.id),p]))
 return [...items.map(row=>({key:"charge:"+row.id,kind:"charge",date:row.service_date||row.created_at||"",posted:row.created_at||"",amount:Number(row.total)||0,currency:row.currency,description:row.description||"Cargo",row})),...allocations.map(row=>{const payment=byId.get(String(row.payment_id));return{key:"payment:"+row.id,kind:"payment",date:payment?.created_at||row.created_at||"",posted:row.created_at||payment?.created_at||"",amount:Number(row.amount)||0,currency:row.currency||payment?.moneda,description:payment?.metodo||"Pago asignado",payment,row}})].sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.posted).localeCompare(String(b.posted))||a.key.localeCompare(b.key))
}
export function folioDateKey(row,basis="service"){const raw=String((basis==="posted"?row.posted:row.date)||"").slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(raw)?raw:""}
const searchText=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
export function filterFolioTransactions(rows,{kind="all",start="",end="",query="",basis="service"}={}){
 const q=searchText(query).trim()
 return rows.filter(r=>{const d=folioDateKey(r,basis);return(kind==="all"||r.kind===kind)&&(!start||d>=start)&&(!end||d<=end)&&(!q||[r.description,r.row?.detail,r.payment?.referencia].some(v=>searchText(v).includes(q)))})
}

// Group display only: do not aggregate currencies, alter rows or change accounting.
export function groupFolioTransactions(rows,basis="service"){const groups=new Map();for(const row of rows){const key=folioDateKey(row,basis);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row)}return [...groups.entries()].sort(([a],[b])=>a===b?0:!a?1:!b?-1:b.localeCompare(a)).map(([key,items])=>({key,rows:items}))}
