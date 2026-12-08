// Cash received is reported in the actual currency delivered, not revalued at today's quote.
export function collectedByCurrency(payments){
 const totals={ARS:0,USD:0};
 for(const p of payments){
  if(["anulado","anulada","cancelado","cancelada","refunded","void","rechazado","rechazada","cancelled","rejected"].includes(String(p.estado||"").toLowerCase())||String(p.source||"").toLowerCase()==="accounts_receivable"||String(p.metodo||"").toLowerCase()==="cuenta corriente")continue;
  const original=String(p.moneda||"").toUpperCase(),actual=String(p.payment_currency||original).toUpperCase();
  if(!["ARS","USD"].includes(actual)||!["ARS","USD"].includes(original))throw Error("Hay pagos con moneda no compatible en el período.");
  const applied=Number(p.monto),refunded=Number(p.refunded_amount??0),received=Number(p.payment_amount??(actual===original?p.monto:NaN));
  if(!Number.isFinite(applied)||!Number.isFinite(refunded)||!Number.isFinite(received)||applied<0||refunded<0||received<0)throw Error("Hay pagos sin información monetaria completa.");
  if(applied===0){if(received!==0)throw Error("Hay un pago sin importe aplicado.");continue;}
  const netReceived=Math.round(received*Math.max(0,Math.min(1,(applied-refunded)/applied))*100);
  totals[actual]+=netReceived;
 }
 return {ARS:totals.ARS/100,USD:totals.USD/100};
}
