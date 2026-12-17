import{supabase}from"../../../../lib/supabase"
import{allRateRows}from"../rates/rateWorkspaceData"

export async function readStayWindow(propertyId,start,end){
 const [reservations,blocks]=await Promise.all([
  allRateRows(()=>supabase.from("reservas").select("id,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,fecha_entrada,fecha_salida,estado,no_show").eq("property_id",propertyId).neq("estado","cancelada").lt("fecha_entrada",end).gt("fecha_salida",start)),
  allRateRows(()=>supabase.from("bloqueos").select("id,habitacion_id,fecha_desde,fecha_hasta").eq("property_id",propertyId).lt("fecha_desde",end).gt("fecha_hasta",start))
 ])
 return {reservations,blocks}
}

export async function changePlanningRoom(propertyId,item,action,roomId,parts,token,reason){
 const transfer=action==="transfer"
 const{data,error}=transfer?await supabase.rpc("hl_complete_planning_move",{p_property:propertyId,p_reservation:item.id,p_revision:item.planning_revision,p_room:roomId}):await supabase.rpc("hl_planning_room_action",{
  p_property:propertyId,p_reservation:item.id,p_revision:item.planning_revision,p_action:action,
  p_room:roomId,p_parts:parts,p_token:token,p_reason:reason.trim()
 })
 if(error)throw error
 if(!data?.ok||Number(data.reservation_id)!==Number(item.id)||Number(data.room_id)!==Number(roomId)||(!transfer&&!(Number(data.revision)>Number(item.planning_revision))))throw Error("Actualizá el Planning para verificar el cambio.")
 return data
}
