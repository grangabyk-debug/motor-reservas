// Public launch navigation; full modules are preserved in the development branch.
export const PUBLIC_LAUNCH_VIEWS=Object.freeze(["dashboard","planning","reservations","quotes","groups","messages","requests","dailycontrol","tasks","maintenance","inventory","guests","dailycash","finance","housekeeping","rates","reports","receptionreports","audit","staff","settings","onboarding","help","support","subscription","services","integrations","portfolio"]);
export const PUBLIC_LAUNCH_GROUPS=Object.freeze([
 {label:"Principal",items:[["dashboard","Dashboard","grid"],["portfolio","Multipropiedad","portfolio"],["planning","Planning","calendar"],["reservations","Reservas","booking"],["quotes","Presupuestos","quote"],["guests","Huéspedes","guest"]]},
 {label:"Operación",items:[["dailycash","Caja y finanzas","cash"],["housekeeping","Housekeeping","clean"],["maintenance","Mantenimiento","wrench"],["rates","Tarifas y disponibilidad","rates"],["reports","Informes","report"]]},
 {label:"Administración",items:[["staff","Equipo","team"],["settings","Configuración","settings"],["onboarding","Puesta en marcha","activity"],["support","Ayuda y soporte","help"],["subscription","Mi suscripción","subscription"]]}
].map(g=>Object.freeze({...g,items:Object.freeze(g.items.map(([id,label,icon])=>Object.freeze({id,label,icon})))})));
// Keep commercial authorization independent of sidebar placement.
export const OPTIONAL_GROUPS=Object.freeze([
 {label:"Gestión adicional",items:[["directbooking","Motor de reservas","link"],["channelmanager","Channel Manager","link"]]}
].map(g=>Object.freeze({...g,items:Object.freeze(g.items.map(([id,label,icon])=>Object.freeze({id,label,icon})))})));
export const RELATED_GROUPS=Object.freeze({
 reservations:[["reservations","Reservas"],["groups","Grupos y eventos"],["dailycontrol","Registro de recepción"]],
 guests:[["guests","Huéspedes"],["messages","Conversaciones"],["requests","Peticiones del huésped"],["integrationmessages","Canales de mensajería"]],
 housekeeping:[["housekeeping","Housekeeping"],["inventory","Inventario y compras"]],
 reports:[["reports","Ocupación y rendimiento"],["receptionreports","Recepción"],["audit","Actividad"],["growth","Ventas y crecimiento"],["revenue","Tarifas inteligentes"],["intelligence","Inteligencia"],["tasks","Control operativo"]],
 directbooking:[["directbooking","Motor de reservas"],["website","Sitio web"],["integrationpayments","Cobros online"]],
 settings:[["settings","Configuración general"],["services","Servicios y extras"],["integrations","Integraciones"]],
 dailycash:[["dailycash","Caja diaria"],["finance","Resumen, cobros y gastos"]],
 support:[["support","Ayuda y soporte"],["help","Centro de ayuda"]]
});
const relatedAliases=Object.fromEntries(Object.entries(RELATED_GROUPS).flatMap(([parent,items])=>items.filter(([id])=>id!==parent).map(([id])=>[id,parent])));
export const PUBLIC_LAUNCH_ALIASES=Object.freeze(relatedAliases);
const optionalViews=new Set(["directbooking","growth","revenue","intelligence","website","channelmanager","integrationmessages","integrationpayments"]);
export function isOptionalView(id){return optionalViews.has(id)}
export function relatedViewItems(view,allowedViews){
  const parent=PUBLIC_LAUNCH_ALIASES[view]||view;
  const items=(RELATED_GROUPS[parent]||[]).filter(([id])=>allowedViews.includes(id));
  // Base screens that previously had no sub-navigation retain their original layout.
  if(parent==="support"||view==="dashboard")return [];
  return items.length>1?items:[];
}
export const PUBLIC_FINANCE_TABS=Object.freeze(["dashboard","payments","expenses","nightaudit","trialbalance","houseaccounts","receivables"]);
export const PUBLIC_SETTINGS_TABS=Object.freeze(["property","preferences","arrival-forms","floors","types","rooms","inventory-sets","sources","cancellation","guest-emails","taxes","payments","fees","commissions","roles"]);
export const PUBLIC_RESERVATION_ACTIONS=Object.freeze(["guest","police"]);
export function isPublicLaunchView(id){return PUBLIC_LAUNCH_VIEWS.includes(id)}
export function publicMenuGroups(allowedViews){const allowed=new Set(allowedViews);return [...PUBLIC_LAUNCH_GROUPS,...OPTIONAL_GROUPS].map(g=>({...g,items:g.items.filter(item=>allowed.has(item.id)||Object.entries(PUBLIC_LAUNCH_ALIASES).some(([child,parent])=>parent===item.id&&allowed.has(child))).map(item=>{if(allowed.has(item.id))return item;const first=RELATED_GROUPS[item.id]?.find(([id])=>allowed.has(id));return first?{...item,label:first[1]}:item})})).filter(g=>g.items.length)}
export function menuDestination(id,allowedViews){if(allowedViews.includes(id))return id;return Object.keys(PUBLIC_LAUNCH_ALIASES).find(child=>PUBLIC_LAUNCH_ALIASES[child]===id&&allowedViews.includes(child))||null}
export function publicNotificationAllowed(item,allowedViews){const target=item?.target==="reservation"?"reservations":item?.target;return allowedViews.includes(target)&&(isPublicLaunchView(target)||isOptionalView(target))}

// Optional modules never change the set/order of tabs that belong to the basic product.
export function relatedViewSections(view,allowedViews){const parent=PUBLIC_LAUNCH_ALIASES[view]||view;if(parent==="support"||view==="dashboard")return {base:[],addons:[]};const items=(RELATED_GROUPS[parent]||[]).filter(([id])=>allowedViews.includes(id));const base=items.filter(([id])=>isPublicLaunchView(id)),addons=items.filter(([id])=>isOptionalView(id));return {base:base.length>1||isOptionalView(view)?base:[],addons}}
export const SETTINGS_TAB_ITEMS=Object.freeze([["property","Propiedad"],["preferences","Preferencias"],["arrival-forms","Campos y fichas de ingreso"],["floors","Pisos"],["types","Tipos de habitación"],["rooms","Habitaciones"],["inventory-sets","Conjuntos de inventario"],["sources","Orígenes de reserva"],["cancellation","Políticas"],["guest-emails","Correos automáticos"],["taxes","Impuestos"],["payments","Medios de cobro"],["fees","Cargos y recargos"],["commissions","Comisiones por canal"],["roles","Roles y permisos"]].map(Object.freeze))
export function basePermissionGroups(){return PUBLIC_LAUNCH_GROUPS.map(g=>({...g,items:g.items.flatMap(item=>[item,...(RELATED_GROUPS[item.id]||[]).filter(([id])=>id!==item.id&&isPublicLaunchView(id)).map(([id,label])=>({id,label}))])}))}
