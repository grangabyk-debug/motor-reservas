const cents=n=>Math.round((Number(n)||0)*100)
export function internalXSelection(preview,ids){
 const all=preview?.lines||[],chosen=all.filter(line=>ids.has(String(line.id))),full=chosen.length>0&&chosen.length===all.length
 const total=full?Number(preview.total):chosen.reduce((n,l)=>n+cents(l.total),0)/100
 const tax=full?Number(preview.tax):chosen.reduce((n,l)=>n+cents(l.tax),0)/100
 return{chosen,full,total,tax,subtotal:full?Number(preview.subtotal):(cents(total)-cents(tax))/100,valid:chosen.length>0&&chosen.length===ids.size&&total>=0}
}

export function matchSelectedXItems(expected,actual){const byId=new Map((actual||[]).map(l=>[String(l.id),l]));return expected.length>0&&expected.every(l=>{const row=byId.get(String(l.id));return row&&cents(row.total)===cents(l.total)&&cents(row.tax)===cents(l.tax)&&row.description===l.description&&Number(row.quantity)===Number(l.quantity)&&String(row.service_date||"")===String(l.service_date||"")&&String(row.detail||"")===String(l.detail||"")})}
