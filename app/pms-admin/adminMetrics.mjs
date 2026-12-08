// The administrator RPC returns counts per property, not unique platform users.
const count=(row,key)=>{const n=Number(row[key]??0);return Number.isFinite(n)&&n>=0?n:0};
export function summarizeAdminMetrics(rows,now=Date.now()){
 const active=rows.filter(r=>r.subscription?.status==="active");
 const mrr={};let incomplete=0;
 for(const {subscription:s} of active){
  const amount=Number(s.price_amount),currency=String(s.price_currency||"").toUpperCase();
  if(s.price_amount==null||s.price_amount===""||!Number.isFinite(amount)||amount<0||!/^[A-Z]{3}$/.test(currency)||!["monthly","annual"].includes(s.billing_cycle)){incomplete++;continue;}
  mrr[currency]=(mrr[currency]||0)+amount/(s.billing_cycle==="annual"?12:1);
 }
 return {hotels:rows.length,operational:rows.filter(r=>r.account_enabled&&!r.maintenance_mode).length,rooms:rows.reduce((sum,r)=>sum+count(r,"rooms"),0),reservations:rows.reduce((sum,r)=>sum+count(r,"reservations"),0),memberships:rows.reduce((sum,r)=>sum+count(r,"members"),0),clients:rows.filter(r=>Boolean(r.subscription)).length,active:active.length,trials:rows.filter(r=>r.subscription?.status==="trialing"&&Date.parse(r.subscription.trial_ends_at)>now).length,pending:rows.reduce((sum,r)=>sum+(Array.isArray(r.pending_requests)?r.pending_requests.length:0),0),mrr:Object.entries(mrr).sort(([a],[b])=>a.localeCompare(b)),incomplete};
}
export function formatMonthlyAmount(currency,amount){return currency+" "+new Intl.NumberFormat("es-AR",{minimumFractionDigits:0,maximumFractionDigits:2}).format(amount)}
