const cents=n=>Math.round((Number(n)||0)*100)
export function internalXSelection(preview,ids){
 const all=preview?.lines||[],chosen=all.filter(line=>ids.has(String(line.id))),full=chosen.length>0&&chosen.length===all.length
 const total=full?Number(preview.total):chosen.reduce((n,l)=>n+cents(l.total),0)/100
 const tax=full?Number(preview.tax):chosen.reduce((n,l)=>n+cents(l.tax),0)/100
 return{chosen,full,total,tax,subtotal:full?Number(preview.subtotal):(cents(total)-cents(tax))/100,valid:chosen.length>0&&total>=0}
}
