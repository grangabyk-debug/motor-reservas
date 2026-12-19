export const SETTINGS_GROUPS=Object.freeze([
 {label:"Propiedad",icon:"portfolio",ids:["property","cancellation","sources"]},
 {label:"Recepción",icon:"guest",ids:["arrival-forms"]},
 {label:"Alojamientos",icon:"inventory",ids:["types","rooms","floors","inventory-sets"]},
 {label:"Usuarios",icon:"team",ids:["roles"]},
 {label:"Sistema",icon:"settings",ids:["preferences"]},
 {label:"Correos",icon:"message",ids:["guest-emails"]},
 {label:"Finanzas",icon:"cash",ids:["payments","taxes","commissions"]},
 {label:"Productos",icon:"services",ids:["services","fees"]},
 {label:"Integraciones",icon:"link",ids:["integrations"]}
])
export const externalSettingsViews=["services","integrations"]
export function directoryTabs(tabs,allowedViews){
 return [...tabs,...[["services","Servicios y extras"],["integrations","Apps externas"]].filter(([id])=>allowedViews.includes(id))]
}
const KEYWORDS={"arrival-forms":"personalizados ficha de registro check in huéspedes reservas firma impresión llegadas",property:"perfil identidad dirección ciudad contacto logo alojamiento",floors:"inventario piso planta nivel",types:"inventario categorías tipos capacidad",rooms:"inventario camas capacidad unidades", "inventory-sets":"conjuntos agrupaciones habitaciones venta manual",commissions:"comisiones costos canales ota porcentaje fijo",sources:"reservas origen canal reserva directa intermediario ota booking com whatsapp",preferences:"moneda horarios check in check out preferencias sistema país auditoría nocturna",cancellation:"reservas no show cancelación anticipada políticas",taxes:"IVA impuestos fiscal facturación",payments:"medios pago efectivo transferencia tarjetas cobros",fees:"cargos recargos tasas servicios extras",roles:"equipo usuarios acceso permisos seguridad", "guest-emails":"correo email comunicaciones confirmación plantillas", "guest-portal":"portal huésped"}
export function groupedSettings(tabs,query=""){
 const normalized=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()
 const q=normalized(query),byId=new Map(tabs),seen=new Set()
 const groups=SETTINGS_GROUPS.map(g=>({label:g.label,icon:g.icon,items:g.ids.filter(id=>byId.has(id)).map(id=>{seen.add(id);return[id,byId.get(id)]})}))
 const rest=tabs.filter(([id])=>!seen.has(id));if(rest.length)groups.push({label:"Otros ajustes",items:rest})
 return groups.map(g=>({...g,items:g.items.filter(([id,label])=>!q||q.split(/\s+/).every(term=>normalized(g.label+" "+label+" "+(KEYWORDS[id]||"")).includes(term)))})).filter(g=>g.items.length)
}

// The old room subtab URLs remain valid; onboarding retains its guided sequence.
export function resolveSettingsTab(tabs,value,roomSection,guided=false){
 const ids=new Set(tabs);if(value==="rooms"&&!guided&&["floors","types","rooms"].includes(roomSection)&&ids.has(roomSection))return roomSection;
 return ids.has(value)?value:"property";
}
