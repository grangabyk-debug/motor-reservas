import{checkoutDefaults,checkoutSettings}from"./directBookingCheckout.mjs"
export const bookingTabs=[
 {id:"identity",label:"Identidad",title:"Identidad del hotel",description:"Personalizá la apariencia del motor de reservas."},
 {id:"rooms",label:"Habitaciones",title:"Habitaciones a la venta",description:"Elegí qué categorías pueden reservarse directamente."},
 {id:"conditions",label:"Condiciones",title:"Condiciones de reserva",description:"Definí las restricciones de estadía y los datos de contacto."},
 {id:"payments",label:"Pagos",title:"Checkout y pagos",description:"Configurá las preferencias de cobro y el mensaje del checkout."},
 {id:"publication",label:"Publicación",title:"Publicación y enlaces",description:"Administrá el acceso al motor público y compartilo."}
]
export const tabFields={identity:["display_name","primary_color","logo_url","hero_url","booking_message"],rooms:["room_type_rules"],conditions:["contact_email","contact_phone","min_nights","min_advance_days","max_advance_days","cancellation_policy"],payments:Object.keys(checkoutDefaults),publication:["enabled"]}
export const validBookingTab=id=>Object.hasOwn(tabFields,id)?id:"identity"
export function tabSnapshot(tab,draft){return Object.fromEntries(tabFields[validBookingTab(tab)].map(k=>[k,draft[k]]))}
function integer(v,min,max,label){if(v===""||v===null||v===undefined||!Number.isInteger(Number(v))||Number(v)<min||Number(v)>max)throw Error("Revisá "+label+".");return Number(v)}
export function sectionPayload(tab,draft,{sellable=true}={}){
 switch(tab){
 case "identity":if(!draft.display_name?.trim())throw Error("Ingresá el nombre del alojamiento.");return {display_name:draft.display_name.trim(),primary_color:draft.primary_color,accent_color:draft.primary_color,logo_url:draft.logo_url||null,hero_url:draft.hero_url||null,booking_message:draft.booking_message||null}
 case "rooms":if(draft.enabled&&!sellable)throw Error("Mantené al menos una habitación disponible para venta online.");return {room_type_rules:draft.room_type_rules||{}}
 case "conditions":{const min=integer(draft.min_advance_days,0,730,"la anticipación mínima"),max=integer(draft.max_advance_days,1,730,"la anticipación máxima");if(max<min)throw Error("La anticipación máxima debe ser mayor o igual a la mínima.");return {contact_email:draft.contact_email||null,contact_phone:draft.contact_phone||null,cancellation_policy:draft.cancellation_policy||null,min_nights:integer(draft.min_nights,1,365,"las noches mínimas"),min_advance_days:min,max_advance_days:max}}
 case "payments":return checkoutSettings(draft)
 case "publication":if(draft.enabled&&!sellable)throw Error("Habilitá al menos una habitación para venta online antes de activar el motor.");if(draft.enabled&&draft.payment_mode!=="at_property")throw Error("El motor básico admite pago en el hotel. Revisá la configuración de cobro avanzada existente.");return {enabled:Boolean(draft.enabled)}
 default:throw Error("Solapa inválida.")
 }}

export const inventoryType=room=>String(room?.tipo||"Habitación").trim()||"Habitación"
export function directBookingInventory(rooms,rules={}){const active=(rooms||[]).filter(r=>r.activa!==false&&!String(r.descripcion||"").startsWith("[QA-PLANNING-LOAD-"));const types=[...new Set(active.map(inventoryType))].sort((a,b)=>a.localeCompare(b,"es"));const groups=types.map(type=>{const units=active.filter(r=>inventoryType(r)===type),enabled=rules?.[type]?.enabled!==false,online=units.filter(r=>r.online_bookable!==false),sellable=online.filter(r=>r.estado!=="mantenimiento"&&r.estado!==null);return {type,units,enabled,online:online.length,sellable:enabled?sellable.length:0}});return {groups,total:active.length,online:groups.reduce((n,g)=>n+g.online,0),sellable:groups.reduce((n,g)=>n+g.sellable,0)}}
