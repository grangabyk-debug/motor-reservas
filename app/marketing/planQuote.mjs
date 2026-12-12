export const ADDONS=Object.freeze([{id:"channel_manager",monthly:89900,name:"Channel Manager",description:"Sincronización con Booking y otros canales.",status:"En validación"},{id:"arca",monthly:89900,name:"Facturación electrónica ARCA",description:"Emisión de comprobantes fiscales.",status:"En validación"},{id:"whatsapp",monthly:149900,name:"OlivIA Ventas 24/7",description:"Atención comercial y seguimiento de consultas por WhatsApp.",status:"En desarrollo"},{id:"ai",monthly:89900,name:"OlivIA Agents",description:"Agentes para recepción, administración y operación. Rutinas y alertas con control humano.",status:"En desarrollo"},{id:"revenue",monthly:149900,name:"Tarifas inteligentes",description:"Herramientas para optimizar ingresos.",status:"En validación"}])
export const formatMoney=n=>new Intl.NumberFormat("es-AR",{maximumFractionDigits:0}).format(n)
export function normalizeQuote(rooms,extras=[]){const count=Number(rooms);if(!Number.isInteger(count)||count<1||count>1000)return null;const selected=ADDONS.filter(a=>Array.isArray(extras)&&extras.includes(a.id)).map(a=>a.id);const base=count<=5?39900:count<=10?59900:count<=15?79900:count<=20?99900:count<=30?139900:null;const priced=ADDONS.filter(a=>selected.includes(a.id)&&a.monthly!==null),pending=ADDONS.filter(a=>selected.includes(a.id)&&a.monthly===null).map(a=>a.id),extrasSubtotal=priced.reduce((sum,a)=>sum+a.monthly,0),subtotal=base===null?null:base+extrasSubtotal;return{rooms:count,extras:selected,base,extrasSubtotal,subtotal,pending,custom:base===null||pending.length>0}}
export function quoteDescription(q){
 const selected=ADDONS.filter(a=>q.extras.includes(a.id));
 const base=q.base===null?"a consultar":"ARS "+formatMoney(q.base)+"/mes";
 const additions=selected.length?" · Adicionales: "+selected.map(a=>a.name+" ("+(a.monthly===null?"a cotizar":"ARS "+formatMoney(a.monthly)+"/mes")+(a.status?"; "+a.status.toLowerCase():"")+")").join(", "):"";
 const total=q.subtotal===null?"":q.extras.length?" · "+(q.pending.length?"Subtotal estimado, sin adicionales pendientes":"Total mensual estimado")+": ARS "+formatMoney(q.subtotal)+"/mes":"";
 return "Cotización orientativa: "+q.rooms+" habitaciones · Base "+base+additions+total+" · Impuestos, disponibilidad y condiciones a confirmar; módulos en desarrollo o validación sujetos a confirmación de activación.";
}
export const argentinaDay=(date=new Date())=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(date)
export const TIMES=["10:00","10:30","11:00","11:30","15:00","15:30","16:00","16:30"]
export function validConsultation(date,time,now=new Date()){if(!/^\d{4}-\d{2}-\d{2}$/.test(date||"")||!TIMES.includes(time))return false;const t=new Date(date+"T"+time+":00-03:00");const today=argentinaDay(now),limit=new Date(today+"T12:00:00-03:00");limit.setDate(limit.getDate()+30);return Number.isFinite(+t)&&argentinaDay(t)===date&&t>now&&date<=argentinaDay(limit)&&![0,6].includes(new Date(date+"T12:00:00-03:00").getUTCDay())}

// Public summary of the shared Base contract; keep aligned with docs/PLAN-BASICO.md.
export const BASE_FEATURES=Object.freeze([
 ["Dashboard, Planning y reservas","Ocupación, recepción, reservas individuales o múltiples habitaciones, huéspedes y bloqueos."],
 ["Presupuestos convertibles","Cotizá y convertí en reserva, reconfirmando disponibilidad."],
 ["Motor de reservas directas","Enlace personalizable, calendario de precios, selección de estadía y pago en el alojamiento."],
 ["Tarifas y disponibilidad","Precios por fecha, restricciones, categorías e inventario."],
 ["Caja y finanzas","Cobros registrados, folios, arqueo, resumen y gastos; sin emisión ARCA."],
 ["Housekeeping","Estado de habitaciones, limpieza y tareas coordinadas con recepción."],
 ["Informes y actividad","Ocupación, ADR, RevPAR, informes de recepción e historial de cambios."],
 ["Equipo y configuración","Roles, permisos, preferencias, impuestos y políticas de reserva."],
 ["Correos para huéspedes","Plantillas y vista previa; envíos automáticos pendientes de habilitación."],
 ["OlivIA incluida","Resumen diario, consultas, informes y borradores; hasta 300 consultas mensuales, sujeto a disponibilidad y permisos."],
 ["Puesta en marcha y soporte","Guías, configuración inicial, ayuda y consulta del plan contratado."]
].map(Object.freeze))
