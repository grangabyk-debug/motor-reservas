// Use Argentina's civil date. A previous banking-day quote is not today's quote.
export function argentinaDate(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const value=key=>parts.find(p=>p.type===key)?.value;
 return [value("year"),value("month"),value("day")].join("-");
}
const validDate=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
export function quoteStatus(quote,today=argentinaDate()){
 const rate=Number(quote?.rate),asOf=quote?.asOf;
 if(!Number.isFinite(rate)||rate<=0||!validDate(asOf)||!validDate(today))return {usable:false,reason:"Cotización no disponible",rate:0,asOf:null};
 const age=(Date.parse(today+"T00:00:00Z")-Date.parse(asOf+"T00:00:00Z"))/86400000;
 if(age<0||age>7)return {usable:false,reason:"Cotización desactualizada o inválida. Usá una cotización manual verificada.",rate:0,asOf};
 return {usable:true,rate,asOf,previous:age>0,age,reason:age>0?"Última cotización publicada (no corresponde a hoy)":"Cotización del día"};
}
