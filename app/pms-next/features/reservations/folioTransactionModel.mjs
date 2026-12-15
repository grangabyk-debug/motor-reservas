// Read-only projection. Preserve the ledger's exact amounts, currency and allocation identity.
export function folioTransactions(items,allocations,payments,{rooms=[],reservation={},folio={},operationalDate=""}={}){
 const byId=new Map(payments.map(p=>[String(p.id),p])),byRoom=new Map(rooms.map(r=>[String(r.id),r.nombre||String(r.id)]))
 const context=(row,payment)=>({room:byRoom.get(String(row.room_id??folio.room_id))||"",reservation:String(reservation.numero_reserva||reservation.id||""),guest:reservation.nombre_huesped||"",actor:row.created_by||payment?.created_by||"",status:row.status==="void"?"void":payment?.estado||row.status||"active"})
 return [...items.map(row=>({key:"charge:"+row.id,kind:"charge",date:row.service_date||row.created_at||"",posted:row.created_at||"",amount:Number(row.total)||0,currency:row.currency,description:row.description||"Cargo",row,scheduledPending:row.status==="active"&&!!operationalDate&&!!row.metadata?.scheduled_service_date&&row.metadata.scheduled_service_date>operationalDate,...context(row)})),...allocations.map(row=>{const payment=byId.get(String(row.payment_id));return{key:"payment:"+row.id,kind:"payment",date:payment?.created_at||row.created_at||"",posted:row.created_at||payment?.created_at||"",amount:Number(row.amount)||0,currency:row.currency||payment?.moneda,description:payment?.metodo||"Pago asignado",payment,row,...context(row,payment)}})].sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.posted).localeCompare(String(b.posted))||a.key.localeCompare(b.key))
}
export function folioDateKey(row,basis="service"){const raw=String((basis==="posted"?row.posted:row.date)||"").slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(raw)?raw:""}
const searchText=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
export function filterFolioTransactions(rows,{kind="all",start="",end="",query="",guestRoom="",basis="service",status="all",audit=false}={}){
 const q=searchText(query).trim(),g=searchText(guestRoom).trim()
 return rows.filter(r=>{const d=folioDateKey(r,basis);return(kind==="all"||r.kind===kind)&&(!start||d>=start)&&(!end||d<=end)&&(audit||r.status!=="void")&&(status==="all"||(status==="pending"?r.scheduledPending:r.status===status&&(status!=="active"||!r.scheduledPending)))&&(!g||[r.guest,r.room].some(v=>searchText(v).includes(g)))&&(!q||[r.description,r.row?.detail,r.payment?.referencia,r.room,r.guest,r.reservation].some(v=>searchText(v).includes(q)))})
}
// Group display only; never infer an actor, guest assignment, or financial state.
export function groupFolioTransactions(rows,basis="service"){const groups=new Map(),dateBasis=["service","posted"].includes(basis);for(const row of rows){const key=dateBasis?folioDateKey(row,basis):String(row[basis]||"");if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row)}return [...groups.entries()].sort(([a],[b])=>a===b?0:!a?1:!b?-1:dateBasis?b.localeCompare(a):a.localeCompare(b,"es",{numeric:true})).map(([key,items])=>({key,rows:items}))}
const cents=value=>Math.round((Number(value)||0)*100)/100
export function folioSummary(items,currency){
 const rows=items.filter(r=>r.status==="active"&&r.currency===currency)
 const result={lodging:0,products:0,other:0,tax:0,total:0,byTax:new Map()}
 for(const r of rows){const total=cents(r.total),tax=cents(r.tax),net=cents(total-tax),key=r.source_type==="lodging"?"lodging":["parking","pet","service","extra"].includes(r.source_type)?"products":"other";result[key]=cents(result[key]+net);result.tax=cents(result.tax+tax);result.total=cents(result.total+total);if(tax!==0){const label=r.tax_rate?"IVA "+r.tax_rate+"%":"Impuestos registrados";result.byTax.set(label,cents((result.byTax.get(label)||0)+tax))}}
 return result
}
export function folioCsv(rows){
 const cell=v=>{let x=String(v??"");if(/^[\s]*[=+@-]/.test(x))x="'"+x;return '"'+x.replaceAll('"','""')+'"'}
 return [["Fecha de servicio","Fecha de registro","Concepto","Habitación","Titular reserva","Estado","Débito","Crédito","Moneda"],...rows.map(r=>[folioDateKey(r,"service"),folioDateKey(r,"posted"),r.description,r.room,r.guest,r.scheduledPending?"pending":r.status,r.kind==="charge"&&r.status!=="void"?r.amount:"",r.kind==="payment"?r.amount:"",r.currency])].map(r=>r.map(cell).join(";")).join("\r\n")
}
