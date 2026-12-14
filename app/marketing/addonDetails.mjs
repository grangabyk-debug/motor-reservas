// Explanatory scope for the shared commercial catalog. These are intended capabilities,
// not assertions of release readiness. Prices and names remain in planQuote.mjs.
export const ADDON_DETAILS=Object.freeze({
 channel_manager:{features:["Conexión con canales de venta compatibles","Sincronización de tarifas y disponibilidad","Recepción de reservas en el PMS"],setup:"Requiere cuentas de los canales autorizadas, mapeo de habitaciones y tarifas, y validación de la conexión."},
 website_booking:{features:["Sitio personalizable para tu alojamiento","Presentación de habitaciones y servicios","Conexión con el motor directo de Base"],setup:"Requiere contenido, identidad del hotel y configuración del sitio. El motor directo ya está incluido en Base."},
 arca:{features:["Emisión de comprobantes fiscales","Vinculación con folios y operaciones","Consulta de comprobantes emitidos"],setup:"Requiere habilitación fiscal, punto de venta, credenciales propias y homologación correspondiente."},
 whatsapp:{features:["Atención comercial por WhatsApp","Seguimiento de consultas","Derivación al equipo del hotel"],setup:"Requiere número y cuenta oficial autorizados, configuración de mensajes y consentimiento; los costos del proveedor se confirman aparte."},
 ai:{features:["Asistencia para recepción y administración","Rutinas y alertas","Acciones sensibles con revisión humana"],setup:"Requiere definir permisos, límites y tareas autorizadas. No sustituye la OlivIA incluida en Base."},
 revenue:{features:["Análisis de ocupación y demanda","Recomendaciones de tarifas","Reglas de aplicación revisadas por el hotel"],setup:"Requiere tarifas e inventario configurados. Los cambios de precio deben respetar las reglas y autorizaciones del hotel."},
 maintenance:{features:["Registro de incidencias","Órdenes de trabajo","Seguimiento de reparaciones"],setup:"Requiere organizar los responsables y las tareas de mantenimiento."},
 purchasing:{features:["Control de existencias y movimientos","Gestión de proveedores","Seguimiento de compras"],setup:"Requiere configurar artículos, unidades, depósitos y proveedores."},
 guest_crm:{features:["Historial comercial de huéspedes","Segmentación","Seguimiento de oportunidades"],setup:"Requiere datos autorizados y consentimiento cuando corresponda; los avisos esenciales de estadía permanecen en Base."},
 intelligence:{features:["Indicadores de gestión avanzados","Análisis comercial","Vista consolidada de propiedades autorizadas"],setup:"Requiere datos suficientes y permisos sobre cada propiedad; no concede acceso a otros hoteles."},
 automations:{features:["Rutinas de operación","Alertas y seguimiento","Coordinación de tareas recurrentes"],setup:"Requiere definir reglas, responsables y autorizaciones antes de ejecutar acciones."},
 groups:{features:["Gestión avanzada de contingentes","Organización de cupos","Coordinación de grupos y eventos"],setup:"Requiere definir cupos, fechas y responsables. No sustituye las reservas grupales básicas."},
 keys_access:{features:["Gestión de accesos","Integraciones con dispositivos compatibles","Control operativo de llaves"],setup:"Requiere hardware compatible, configuración y permisos; el equipamiento no está incluido en el abono."}
});
