// Projection only: preserve exact allocated amounts and currencies, never mutate ledger.
export function folioTransactions(items,allocations,payments){
 const byId=new Map(payments.map(p=>[String(p.id),p]))
 return [...items.map(row=>({key:"charge:"+row.id,kind:"charge",date:row.service_date||row.created_at||"",posted:row.created_at||"",amount:Number(row.total)||0,currency:row.currency,description:row.description||"Cargo",row})),...allocations.map(row=>{const payment=byId.get(String(row.payment_id));return{key:"payment:"+row.id,kind:"payment",date:payment?.created_at||row.created_at||"",posted:row.created_at||payment?.created_at||"",amount:Number(row.amount)||0,currency:row.currency||payment?.moneda,description:payment?.metodo||"Pago asignado",payment,row}})].sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.posted).localeCompare(String(b.posted))||a.key.localeCompare(b.key))
}
export function filterFolioTransactions(rows,{kind="all",start="",end="",query=""}={}){
 const q=String(query).trim().toLowerCase()
 return rows.filter(r=>{const d=String(r.date).slice(0,10);return(kind==="all"||r.kind===kind)&&(!start||d>=start)&&(!end||d<=end)&&(!q||[r.description,r.row?.detail,r.payment?.referencia].some(v=>String(v||"").toLowerCase().includes(q)))})
}
