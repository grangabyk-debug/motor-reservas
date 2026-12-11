// Public launch navigation; full modules are preserved in the development branch.
export const PUBLIC_LAUNCH_VIEWS=Object.freeze(["dashboard","planning","reservations","quotes","directbooking","guests","dailycash","finance","housekeeping","rates","reports","receptionreports","audit","staff","settings","onboarding","help","support","subscription"]);
export const PUBLIC_LAUNCH_GROUPS=Object.freeze([
 {label:"Principal",items:[["dashboard","Dashboard","grid"],["planning","Planning","calendar"],["reservations","Reservas","booking"],["quotes","Presupuestos","quote"],["directbooking","Reservas directas","link"],["guests","Huéspedes","guest"]]},
 {label:"Operación",items:[["dailycash","Caja y finanzas","cash"],["housekeeping","Housekeeping","clean"],["rates","Tarifas y disponibilidad","rates"],["reports","Informes","report"]]},
 {label:"Administración",items:[["staff","Equipo","team"],["settings","Configuración","settings"],["onboarding","Puesta en marcha","activity"],["support","Ayuda y soporte","help"],["subscription","Mi suscripción","subscription"]]}
].map(g=>Object.freeze({...g,items:Object.freeze(g.items.map(([id,label,icon])=>Object.freeze({id,label,icon})))})));
// Additional navigation is derived from the same allowed views as the workspace.
export const OPTIONAL_GROUPS=Object.freeze([
 {label:"Operación avanzada",items:[["tasks","Control de operación","activity"],["requests","Solicitudes","request"],["messages","Mensajes","message"],["dailycontrol","Control diario","activity"],["maintenance","Mantenimiento","wrench"],["inventory","Inventario","inventory"],["services","Servicios y extras","services"]]},
 {label:"Gestión comercial",items:[["portfolio","Cartera","portfolio"],["growth","Ventas y crecimiento","growth"],["revenue","Revenue","rates"],["intelligence","Inteligencia","report"],["website","Sitio web","link"],["channelmanager","Channel Manager","link"]]},
 {label:"Integraciones",items:[["integrations","Apps externas","link"],["integrationapi","REST API","link"],["integrationmessages","Mensajería","message"],["integrationpayments","Pagos online","cash"]]}
].map(g=>Object.freeze({...g,items:Object.freeze(g.items.map(([id,label,icon])=>Object.freeze({id,label,icon})))})));
const optionalViews=new Set(OPTIONAL_GROUPS.flatMap(g=>g.items.map(i=>i.id)));
export function isOptionalView(id){return optionalViews.has(id)}
export const PUBLIC_LAUNCH_ALIASES=Object.freeze({finance:"dailycash",receptionreports:"reports",audit:"reports",help:"support"});
export const PUBLIC_FINANCE_TABS=Object.freeze(["dashboard","payments","expenses"]);
export const PUBLIC_SETTINGS_TABS=Object.freeze(["property","rooms","preferences","taxes","cancellation","guest-emails","roles"]);
export const PUBLIC_RESERVATION_ACTIONS=Object.freeze(["guest","police"]);
export function isPublicLaunchView(id){return PUBLIC_LAUNCH_VIEWS.includes(id)}
export function publicMenuGroups(allowedViews){const allowed=new Set(allowedViews);return [...PUBLIC_LAUNCH_GROUPS,...OPTIONAL_GROUPS].map(g=>({...g,items:g.items.filter(item=>allowed.has(item.id)||Object.entries(PUBLIC_LAUNCH_ALIASES).some(([child,parent])=>parent===item.id&&allowed.has(child)))})).filter(g=>g.items.length)}
export function menuDestination(id,allowedViews){if(allowedViews.includes(id))return id;return Object.keys(PUBLIC_LAUNCH_ALIASES).find(child=>PUBLIC_LAUNCH_ALIASES[child]===id&&allowedViews.includes(child))||null}
export function publicNotificationAllowed(item,allowedViews){const target=item?.target==="reservation"?"reservations":item?.target;return allowedViews.includes(target)&&(isPublicLaunchView(target)||isOptionalView(target))}
