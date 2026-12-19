export const folders=[["active","Activas"],["noshow","No Shows"],["trash","Canceladas"]]
export function listActions(item,mode){
 if(mode==="trash")return {primary:null,record:true,noShow:false,cancel:false,restore:true}
 if(item.estado==="cancelada")return {primary:null,record:true,noShow:false,cancel:false,restore:false}
 if(item.no_show)return {primary:null,record:true,noShow:item.estado!=="alojado"&&item.estado!=="finalizada",cancel:false,restore:false}
 if(item.estado==="finalizada")return {primary:null,record:true,noShow:false,cancel:false,restore:false}
 if(item.estado==="alojado")return {primary:"checkout",record:true,noShow:false,cancel:false,restore:false}
 return {primary:item.planning_pending_rooms?.length?null:"checkin",record:true,noShow:true,cancel:true,restore:false}
}
export const stateLabel=item=>item.no_show?"No Show":({alojado:"En hotel",finalizada:"Finalizada",cancelada:"Cancelada",tentativa:"Tentativa",pendiente:"Pendiente",confirmada:"Confirmada"}[item.estado]||"")
export const activeFilterCount=(payment,created)=>Number(payment!=="all")+Number(created!=="all")

const normalizeSearch=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ")
export function matchesReservationSearch(item,query){
 const term=normalizeSearch(query)
 if(!term)return true
 const fields=[item.numero_reserva,item.id,item.nombre_huesped,item.email_huesped,item.telefono_huesped,item.canal_reserva,item.codigo_canal,...(item.rooms||[]).map(room=>room.nombre)].map(normalizeSearch)
 if(term.split(" ").every(part=>fields.some(field=>field.includes(part))))return true
 const phone=term.replace(/\D/g,"")
 return /^[+\d\s().-]+$/.test(term)&&phone.length>=3&&String(item.telefono_huesped||"").replace(/\D/g,"").includes(phone)
}
