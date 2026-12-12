export const folders=[["active","Activas"],["noshow","No Shows"],["trash","Canceladas"]]
export function listActions(item,mode){
 if(mode==="trash")return {primary:null,record:true,noShow:false,cancel:false,restore:true}
 if(item.estado==="cancelada")return {primary:null,record:true,noShow:false,cancel:false,restore:false}
 if(item.no_show)return {primary:null,record:true,noShow:item.estado!=="alojado"&&item.estado!=="finalizada",cancel:false,restore:false}
 if(item.estado==="finalizada")return {primary:null,record:true,noShow:false,cancel:false,restore:false}
 if(item.estado==="alojado")return {primary:"checkout",record:true,noShow:false,cancel:true,restore:false}
 return {primary:"checkin",record:true,noShow:true,cancel:true,restore:false}
}
export const stateLabel=item=>item.no_show?"No Show":({alojado:"En hotel",finalizada:"Finalizada",cancelada:"Cancelada",tentativa:"Tentativa",pendiente:"Pendiente",confirmada:"Confirmada"}[item.estado]||"")
export const activeFilterCount=(payment,created)=>Number(payment!=="all")+Number(created!=="all")
