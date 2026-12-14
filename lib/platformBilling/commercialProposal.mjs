import {ADDONS,normalizeQuote} from "../../app/marketing/planQuote.mjs";
const cents=v=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=100000000000;
export function makeProposal({rooms,extras=[],monthlyCents,oneTimeCents=0,concept="",propertyName=""}){
 if(!Number.isInteger(rooms)||rooms<1||rooms>1000||!Array.isArray(extras)||new Set(extras).size!==extras.length||extras.some(x=>!ADDONS.some(a=>a.id===x))||!cents(monthlyCents)||monthlyCents===0||!cents(oneTimeCents)||typeof concept!=="string"||concept.length>200||typeof propertyName!=="string"||propertyName.trim().length<1||propertyName.length>160||(oneTimeCents>0&&!concept.trim()))throw Error("Revisá los datos de la propuesta.");
 const quote=normalizeQuote(rooms,extras);
 return {propertyName:propertyName.trim(),rooms,baseReference:quote.base===null?null:quote.base*100,extras:ADDONS.filter(a=>extras.includes(a.id)).map(a=>({id:a.id,name:a.name,referenceCents:a.monthly===null?null:a.monthly*100,status:a.status})),monthlyCents,oneTimeCents,concept:concept.trim(),currency:"ARS",trialDays:14,kind:"draft",requiresReview:extras.length>0};
}
const money=n=>new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS"}).format(n/100);
export function proposalText(p){
 return ["Habitación Llena · Propuesta comercial",p.propertyName,p.rooms+" habitaciones","Starter incluido",...p.extras.map(a=>a.name+" — "+a.status+"; sujeto a disponibilidad"),"Abono mensual propuesto: "+money(p.monthlyCents),...(p.oneTimeCents?["Pago único propuesto ("+p.concept+"): "+money(p.oneTimeCents)]:[]),"14 días de prueba del Starter desde el alta aprobada. Los adicionales requieren confirmación de disponibilidad y condiciones.","Importes en ARS. Condiciones e impuestos a confirmar antes de contratar.","Borrador de propuesta, no constituye una contratación ni un enlace de pago."].join("\n");
}
