// A single definition for required configuration and saved onboarding progress.
const text=v=>typeof v==="string"&&v.trim().length>0;
const number=v=>v!==null&&v!==undefined&&String(v).trim()!==""&&Number.isFinite(Number(v));
const time=v=>typeof v==="string"&&/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v);
export const CURRENCIES=["ARS","USD","EUR","BRL","CLP","UYU"];
export function validTimezone(v){if(!text(v))return false;try{new Intl.DateTimeFormat("es-AR",{timeZone:v.trim()});return true}catch{return false}}
export function propertyIssues(v={}){return [...(!text(v?.name)?["Nombre del alojamiento"]:[]),...(!text(v?.city)?["Ciudad"]:[])]}
export function preferenceIssues(v={}){return [...(!CURRENCIES.includes(v?.currency)?["Moneda"]:[]),...(!time(v?.checkin_time)?["Horario de check-in"]:[]),...(!time(v?.checkout_time)?["Horario de check-out"]:[]),...(!validTimezone(v?.timezone)?["Zona horaria válida"]:[])]}
export function taxIssues(v={}){if(typeof v?.enabled!=="boolean")return ["Confirmar si corresponde aplicar impuestos"];return [...(!text(v.country)?["País fiscal"]:[]),...(v.enabled&&(!number(v.vat_rate)||Number(v.vat_rate)<0||Number(v.vat_rate)>100)?["IVA entre 0 y 100%"]:[]),...(v.enabled&&!text(v.default_recipient_condition)?["Condición IVA"]:[])]}
export function roomIssues(v={},typeName=v?.tipo){return [...(!text(v?.nombre)?["Nombre o número"]:[]),...(v?.activa!==false&&!text(typeName)?["Tipo de habitación"]:[]),...(!number(v?.capacidad)||!Number.isInteger(Number(v.capacidad))||Number(v.capacidad)<1||Number(v.capacidad)>30?["Capacidad de 1 a 30"]:[]),...(v?.activa!==false&&(!number(v?.precio)||Number(v.precio)<=0)?["Tarifa mayor a cero"]:[])]}
export function typeIssues(v={}){return [...(!text(v?.name)?["Nombre del tipo"]:[]),...(!number(v?.capacity)||!Number.isInteger(Number(v.capacity))||Number(v.capacity)<1||Number(v.capacity)>30?["Capacidad de 1 a 30"]:[])]}
export function setupStatus({identity,rooms=[],settings={},members=[]}={}){const active=rooms.filter(r=>r.activa===true);return {identity:propertyIssues(identity).length===0,rooms:active.length>0,types:active.length>0&&active.every(r=>roomIssues(r).length===0),hours:preferenceIssues(settings?.preferences).length===0,taxes:taxIssues(settings?.taxes).length===0,team:members.some(m=>Boolean(m.user_id)&&m.role==="owner")}}
