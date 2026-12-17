import{isPublicLaunchView,isOptionalView}from"./publicLaunchMenu.mjs"
export const PRIMARY_NAV=[
  {id:"dashboard",label:"Dashboard",icon:"grid"},
  {id:"portfolio",label:"Multipropiedad",icon:"portfolio"},
  {id:"planning",label:"Planning",icon:"calendar"},
  {id:"reservations",label:"Reservas",icon:"booking"},
  {id:"groups",label:"Grupos y eventos",icon:"team"},
  {id:"quotes",label:"Presupuestos",icon:"quote"},
  {id:"guests",label:"Huéspedes",icon:"guest"},
  {id:"messages",label:"Conversaciones",icon:"message"},
]

export const RECEPTION_NAV=[
  {id:"dailycash",label:"Caja diaria",icon:"cash"},
  {id:"dailycontrol",label:"Registro de recepción",icon:"activity"},
  {id:"receptionreports",label:"Informes de recepción",icon:"report"},
]

export const HOUSEKEEPING_NAV=[
  {id:"housekeeping",label:"Housekeeping",icon:"clean"},
]

export const OPERATIONS_NAV=[
  {id:"maintenance",label:"Mantenimiento",icon:"wrench"},
  {id:"inventory",label:"Inventario",icon:"inventory"},
  {id:"services",label:"Servicios y extras",icon:"services"},
  {id:"rates",label:"Tarifas y disponibilidad",icon:"rates"},
]

export const MANAGEMENT_NAV=[
  {id:"finance",label:"Finanzas",icon:"cash"},
  {id:"revenue",label:"Revenue",icon:"rates"},
  {id:"growth",label:"Ventas y crecimiento",icon:"growth"},
  {id:"intelligence",label:"Inteligencia",icon:"report"},
  {id:"reports",label:"Informes",icon:"report"},
  {id:"onboarding",label:"Puesta en marcha",icon:"activity"},
  {id:"directbooking",label:"Reservas directas",icon:"link"},
  {id:"website",label:"Sitio web",icon:"link"},
  {id:"channelmanager",label:"Channel Manager",icon:"link"},
  {id:"audit",label:"Actividad",icon:"activity"},
  {id:"staff",label:"Equipo",icon:"team"},
  {id:"settings",label:"Configuración",icon:"settings"},
  {id:"help",label:"Centro de ayuda",icon:"help"},
  {id:"support",label:"Feedback y soporte",icon:"help"},
]

export const INTEGRATIONS_NAV=[
  {id:"integrations",label:"Apps externas",icon:"link"},
  {id:"integrationapi",label:"REST API",icon:"link"},
  {id:"integrationmessages",label:"Mensajería",icon:"message"},
  {id:"integrationpayments",label:"Pagos",icon:"cash"},
]

export const HIDDEN_NAV=[
  {id:"tasks",label:"Control operativo",icon:"activity"},
  {id:"requests",label:"Peticiones del huésped",icon:"request"},
  {id:"subscription",label:"Mi suscripción",icon:"subscription"},
]

export const NAV_LABELS=[...PRIMARY_NAV,...RECEPTION_NAV,...HOUSEKEEPING_NAV,...OPERATIONS_NAV,...MANAGEMENT_NAV,...INTEGRATIONS_NAV,...HIDDEN_NAV].reduce((acc,item)=>{acc[item.id]=item.label;return acc},{})

export const VIEW_MODULES={
  groups:"groups",dashboard:"core_pms",portfolio:"intelligence",tasks:"core_pms",planning:"core_pms",reservations:"core_pms",quotes:"core_pms",guests:"core_pms",messages:"core_pms",
  dailycash:"core_pms",dailycontrol:"core_pms",finance:"finance",receptionreports:"core_pms",
  housekeeping:"housekeeping",maintenance:"maintenance",inventory:"purchasing",services:"core_pms",rates:"core_pms",
  onboarding:"core_pms",directbooking:"booking_engine",website:"website_booking",growth:"guest_crm",revenue:"revenue",intelligence:"intelligence",channelmanager:"channel_manager",
  reports:"core_pms",audit:"core_pms",staff:"core_pms",settings:"core_pms",help:"core_pms",support:"core_pms",
  integrations:"automations",integrationapi:"automations",integrationmessages:"automations",integrationpayments:"automations",
  requests:"core_pms",subscription:"core_pms"
}

export const VIEW_DESCRIPTIONS={
  groups:"Organizá contingentes, eventos, participantes y reservas vinculadas.",
  dashboard:"Resumen operativo del hotel: llegadas, huéspedes alojados, salidas, ocupación, habitaciones y alertas que requieren atención.",portfolio:"Compará ocupación, llegadas, salidas y tareas de las propiedades autorizadas sin mezclar inventarios.",tasks:"Detalle operativo para investigar excepciones, próximas horas, integraciones y recomendaciones explicables desde una sola vista.",planning:"Calendario operativo para crear, mover, extender y revisar reservas y disponibilidad por habitación.",reservations:"Listado y ficha completa de cada reserva, con huéspedes, estadía, pagos, documentos, historial y acciones de recepción.",quotes:"No bloquean habitaciones. Se revalida la disponibilidad al confirmar. Convertí el presupuesto en reserva con los datos ya cargados.",guests:"Historial y perfil de huéspedes para reconocer repetidores, preferencias, idioma, etiquetas y datos de contacto.",messages:"Centraliza comunicaciones vinculadas a huéspedes y reservas para que el seguimiento quede asociado a la operación.",dailycash:"Caja operativa de recepción por día: cobros de reservas, efectivo, transferencias, tarjetas, movimientos, comprobantes y arqueo.",dailycontrol:"Registrá entradas y salidas de visitantes, vehículos y equipajes, vinculados a reservas cuando corresponda.",finance:"Análisis, cobros, gastos y documentos. La operación de caja se gestiona desde Caja diaria.",receptionreports:"Elegí un informe operativo para editarlo, imprimirlo o exportarlo a Excel.",housekeeping:"Gestioná habitaciones, limpiezas y tareas. La cola se ordena por urgencia; podés activar alertas.",requests:"Registrá peticiones, asigná responsables y seguí su resolución. Prioridades: urgente, alta, media y baja.",maintenance:"Órdenes de trabajo, preventivos, activos, proveedores y habitaciones fuera de venta.",inventory:"Stock operativo, movimientos y niveles de reposición de insumos utilizados por el hotel.",services:"Catálogo de servicios y extras para agregar a reservas y cuentas de huéspedes.",rates:"Editá tarifas y restricciones por fecha. Sin precio específico sólo se hereda una tarifa única de categoría para esa fecha; si falta o es ambigua, se informa sin tarifa.",onboarding:"Checklist de implementación para saber qué falta antes de operar y vender con una propiedad.",directbooking:"Compartí tu enlace por WhatsApp, Instagram, Google o tu web. Tarifas y disponibilidad salen del PMS.",website:"Publicá la web del hotel con contacto directo. Si contrataste el motor, también podés recibir reservas.",growth:"Indicadores y herramientas comerciales para entender origen de reservas, producción y oportunidades de venta.",revenue:"Recomendaciones basadas en reservas reales, sin modificar tarifas automáticamente.",intelligence:"KPIs, canales, finanzas, pickup, booking window y rendimiento por tipo de habitación.",channelmanager:"Conectá OTAs y sincronizá disponibilidad, tarifas, restricciones y reservas desde un solo inventario.",reports:"Informes operativos, comerciales y financieros construidos con los datos reales de la propiedad.",audit:"Historial de solo lectura de cambios del PMS. No muestra credenciales ni datos internos.",staff:"Usuarios, roles, permisos y procedimientos operativos de la propiedad.",integrations:"Conectores externos útiles para ampliar el PMS sin mezclar la operación diaria.",integrationapi:"Acceso programático seguro a Habitación Llena para integraciones propias.",integrationmessages:"Canales de mensajería conectados a la operación y a los huéspedes.",integrationpayments:"Pasarelas de pago y estado de las conexiones de cobro online.",subscription:"Plan contratado, habitaciones incluidas, módulos habilitados y solicitudes de cambio.",settings:"Configuración de la propiedad, preferencias operativas, branding, reglas y funciones habilitadas.",help:"Buscá guías por área o procedimiento. Para consultas particulares, contactá soporte.",support:"Consultá al asistente o al equipo humano de Habitación Llena. También podés enviar ideas y mejoras."
}
export const ALL_VIEWS=Object.keys(NAV_LABELS)

function commercialViewAllowed(view,featureFlags={}){const modules=featureFlags?.__modules;if((!isPublicLaunchView(view)&&!isOptionalView(view))||!modules||typeof modules!=="object"||Array.isArray(modules))return false;const moduleCode=VIEW_MODULES[view];return modules.core_pms===true&&modules[moduleCode]===true&&(view!=="integrationpayments"||modules.finance===true)}

export const ROLE_VIEWS={
  owner:ALL_VIEWS,manager:ALL_VIEWS,admin:ALL_VIEWS,
  reception:["dashboard","tasks","planning","reservations","quotes","groups","guests","messages","requests","dailycash","dailycontrol","finance","receptionreports","inventory","services","rates","audit","help","support"],
  night_audit:["dashboard","tasks","planning","reservations","quotes","groups","guests","messages","requests","dailycash","dailycontrol","finance","receptionreports","inventory","services","rates","reports","audit","help","support"],
  housekeeping:["dashboard","tasks","housekeeping","inventory","help","support"],
  maintenance:["dashboard","tasks","maintenance","inventory","help","support"],
  revenue:["dashboard","portfolio","tasks","planning","reservations","quotes","guests","services","dailycash","rates","finance","website","growth","revenue","intelligence","channelmanager","reports","help","support"],
  member:["dashboard","help","support"]
}
export function getAllowedViews(role,featureFlags={},rolePermissions={}){const normalized=role||"member";let allowed;if(normalized==="owner"||normalized==="manager"||normalized==="admin")allowed=ALL_VIEWS;else if(Array.isArray(rolePermissions?.[normalized]))allowed=["dashboard",...rolePermissions[normalized],"help","support"];else allowed=ROLE_VIEWS[normalized]||ROLE_VIEWS.member;const unique=[...new Set(allowed.filter(view=>Object.prototype.hasOwnProperty.call(NAV_LABELS,view)))];return unique.filter(view=>!(["inventory","groups","maintenance"].includes(view)&&featureFlags.__hiddenAreas?.includes(view))&&(view!=="requests"||featureFlags.guest_requests===true)&&commercialViewAllowed(view,featureFlags))}
export function canOpenView(role,view,featureFlags={},rolePermissions={}){if(!Object.prototype.hasOwnProperty.call(NAV_LABELS,view))return false;return getAllowedViews(role,featureFlags,rolePermissions).includes(view)}
export function filterNavForRole(items,role,featureFlags={},rolePermissions={}){const allowed=new Set(getAllowedViews(role,featureFlags,rolePermissions));return items.filter(item=>allowed.has(item.id))}