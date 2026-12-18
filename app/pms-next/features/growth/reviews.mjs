export function reviewStats(rows){
 return {pending:rows.filter(r=>r.status==="new").length,score:rows.length?(rows.reduce((n,r)=>n+r.score,0)/rows.length).toLocaleString("es-AR",{minimumFractionDigits:1,maximumFractionDigits:1}):"—"}
}
export function filterReviews(rows,filter){
 return rows.filter(r=>!filter||(filter==="low"?r.score<=3:r.status===filter))
}
