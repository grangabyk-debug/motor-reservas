export const SETTINGS_GROUPS=Object.freeze([{label:"Alojamiento",ids:["property","preferences"]},{label:"Inventario",ids:["floors","types","rooms","inventory-sets"]},{label:"Reservas",ids:["sources","cancellation","guest-emails"]},{label:"Finanzas",ids:["taxes","payments","fees","commissions"]},{label:"Usuarios",ids:["roles"]}])
const KEYWORDS={property:"identidad dirección ciudad contacto logo alojamiento",floors:"piso planta nivel",types:"categorías tipos capacidad",rooms:"camas capacidad unidades", "inventory-sets":"conjuntos agrupaciones habitaciones venta manual",commissions:"comisiones costos canales ota porcentaje fijo",sources:"origen canal reserva directa intermediario ota booking com whatsapp",preferences:"moneda horarios check in check out preferencias sistema país auditoría nocturna",cancellation:"reservas no show cancelación anticipada políticas",taxes:"IVA impuestos fiscal facturación",payments:"medios pago efectivo transferencia tarjetas cobros",fees:"cargos recargos tasas servicios extras",roles:"equipo usuarios acceso permisos seguridad", "guest-emails":"correo email comunicaciones confirmación plantillas", "guest-portal":"portal huésped"}
export function groupedSettings(tabs,query=""){
 const normalized=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()
 const q=normalized(query),byId=new Map(tabs),seen=new Set()
 const groups=SETTINGS_GROUPS.map(g=>({label:g.label,items:g.ids.filter(id=>byId.has(id)).map(id=>{seen.add(id);return[id,byId.get(id)]})}))
 const rest=tabs.filter(([id])=>!seen.has(id));if(rest.length)groups.push({label:"Otros ajustes",items:rest})
 return groups.map(g=>({...g,items:g.items.filter(([id,label])=>!q||q.split(/\s+/).every(term=>normalized(g.label+" "+label+" "+(KEYWORDS[id]||"")).includes(term)))})).filter(g=>g.items.length)
}

// The old room subtab URLs remain valid; onboarding retains its guided sequence.
export function resolveSettingsTab(tabs,value,roomSection,guided=false){
 const ids=new Set(tabs);if(value==="rooms"&&!guided&&["floors","types","rooms"].includes(roomSection)&&ids.has(roomSection))return roomSection;
 return ids.has(value)?value:"property";
}
