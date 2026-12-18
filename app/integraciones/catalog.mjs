export const services=[
 ["arca","ARCA","Facturación","Facturación electrónica ARCA","Configurá el punto de venta y el certificado fiscal del hotel.","arca"],
 ["mp","Mercado Pago","Pagos","Sitio web","Consultá la conexión de cobros del sitio. Para cobrar reservas también necesitás el motor.","website_booking","integrationpayments"],
 ["pl","PriceLabs","Tarifas","Tarifas inteligentes","Revisá la conexión de precios y el mapeo de habitaciones.","revenue","revenue"],
 ["locks","Llaves y accesos","Accesos","Cerraduras electrónicas","Accesos por habitación y vigencia de la estadía. La conexión de cerraduras todavía no está habilitada."],
 ["wa","WhatsApp","Mensajería","OlivIA Pro","Consultas y seguimiento comercial por WhatsApp."],
 ["ga","Google Analytics","Analítica","Sitio web y motor","Medición de visitas y conversiones en el canal directo."],
 ["tg","Telegram","Mensajería","Mensajería","Avisos operativos para el equipo del hotel."],
 ["gm","Gmail","Mensajería","Mensajería","Correos de la casilla del hotel asociados al huésped."]
].map(([id,name,category,product,description,permission,view])=>({id,name,category,product,description,permission,view}))
const normalize=value=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()
export function filterServices(query,category){
 return services.filter(s=>(!category||s.category===category)&&normalize([s.name,s.category,s.product,s.description].join(" ")).includes(normalize(query)))
}
export function canConfigure(service,modules,views){
 return Boolean(service.permission&&modules?.core_pms===true&&modules[service.permission]===true&&views.includes(service.view||"integrations"))
}
