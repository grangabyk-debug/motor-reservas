const DAY=86400000
const pad=value=>String(value).padStart(2,"0")
const fromKey=value=>{const[y,m,d]=String(value).split("-").map(Number);return new Date(y,m-1,d,12)}
const dateKey=date=>`${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`
const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||""))

export const addDays=(value,amount)=>dateKey(new Date(fromKey(value).getTime()+amount*DAY))
export const diffDays=(a,b)=>Math.max(1,Math.round((fromKey(b)-fromKey(a))/DAY))
export const unique=values=>[...new Set((values||[]).filter(Boolean).map(value=>String(value)))]
export const money=(value,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",minimumFractionDigits:0,maximumFractionDigits:2}).format(Number(value)||0)
export const capacity=room=>Math.max(1,Number(room?.capacidad)||1)
export const roundMoney=value=>Math.round((Number(value)||0)*100)/100

const releasedRoomIds=item=>new Set(Object.entries(item?.room_checkout_dates||{}).filter(([,value])=>validDate(value)).map(([id])=>String(id)))
const activeRoomIds=item=>{
  const all=unique([item?.habitacion_id,...(item?.habitaciones_ids||[])])
  const released=releasedRoomIds(item),active=all.filter(id=>!released.has(id))
  return active.length?active:all
}

export function initialReservationEditDraft(item,assigned){
  const ids=activeRoomIds(item),details=Array.isArray(item.habitaciones_detalle)?item.habitaciones_detalle:[],roomAssignments={}
  for(const id of ids){const room=assigned.find(value=>String(value.id)===id),detail=details.find(value=>String(value?.habitacion_id)===id)||{},beds=detail.rooming||{};roomAssignments[id]={soldAs:detail.categoria_vendida||room?.tipo||"Habitación",guests:Math.max(0,Number(detail.huespedes)||0),matrimonial:Math.max(0,Number(beds.matrimonial)||0),individual:Math.max(0,Number(beds.individual)||0),rate:Number(detail.tarifa_noche??(ids.length===1?item.tarifa_noche:room?.precio)??0)||0}}
  const earlyAmount=Math.max(0,Number(item.early_checkin_importe)||0),lateAmount=Math.max(0,Number(item.late_checkout_importe)||0)
  const taxEnabled=Boolean(item.impuestos_desglosados),storedNet=Math.max(0,Number(item.precio_sin_impuestos_nacionales)||Number(item.subtotal)||0),storedVat=Math.max(0,Number(item.iva_importe)||0),vatRate=taxEnabled?Math.max(0,Number(item.iva_porcentaje)||(storedNet>0?roundMoney(storedVat/storedNet*100):0)):0
  return{start:item.fecha_entrada,end:item.fecha_salida,guests:Math.max(1,Number(item.cantidad_huespedes)||1),phone:item.telefono_huesped||"",regimen:item.regimen||"Alojamiento",roomId:ids[0]||"",roomIds:ids,roomAssignments,rate:Number(item.tarifa_noche)||0,currency:item.moneda||"ARS",impuestosDesglosados:taxEnabled,ivaPorcentaje:vatRate,earlyCheckin:Boolean(item.early_checkin)||earlyAmount>0,lateCheckout:Boolean(item.late_checkout)||lateAmount>0,originalEarlyAmount:earlyAmount,originalLateAmount:lateAmount}
}

export function originalNightlyRate(item,currentIds){
  const details=Array.isArray(item?.habitaciones_detalle)?item.habitaciones_detalle:[],released=releasedRoomIds(item)
  const active=(currentIds||[]).filter(id=>!released.has(String(id)))
  return active.reduce((sum,id)=>{const detail=details.find(value=>String(value?.habitacion_id)===String(id));return sum+Math.max(0,Number(detail?.tarifa_noche)||0)},0)||Number(item?.tarifa_noche)||0
}

export function buildReservationMetadataPatch({baseItem,draft,details,ids,effectiveNightly,addedStayAmount=0,earlyPercent,latePercent,newNights}){
  const oldEarly=Math.max(0,Number(baseItem.early_checkin_importe)||0),oldLate=Math.max(0,Number(baseItem.late_checkout_importe)||0)
  const nextEarly=draft.earlyCheckin?(draft.originalEarlyAmount>0?draft.originalEarlyAmount:roundMoney(effectiveNightly*earlyPercent/100)):0
  const nextLate=draft.lateCheckout?(draft.originalLateAmount>0?draft.originalLateAmount:roundMoney(effectiveNightly*latePercent/100)):0
  const taxEnabled=Boolean(baseItem.impuestos_desglosados),vatRate=taxEnabled?Math.max(0,Number(baseItem.iva_porcentaje)||0):0
  const totalNow=Math.max(0,Number(baseItem.precio_total)||0),vatNow=Math.max(0,Number(baseItem.iva_importe)||0)
  const currentNet=taxEnabled?Math.max(0,Number(baseItem.precio_sin_impuestos_nacionales??(totalNow-vatNow))||0):totalNow
  const delta=roundMoney(Math.max(0,Number(addedStayAmount)||0)+nextEarly-oldEarly+nextLate-oldLate),nextNet=roundMoney(Math.max(0,currentNet+delta)),nextVat=taxEnabled?roundMoney(Math.max(0,vatNow+roundMoney((nextNet-currentNet)*vatRate/100))):0,nextTotal=roundMoney(totalNow+(nextNet-currentNet)+(nextVat-(taxEnabled?vatNow:0)))
  const financialPatch=delta===0?{}:{subtotal:roundMoney(nextNet+Math.max(0,Number(baseItem.descuento_importe)||0)),precio_sin_impuestos_nacionales:nextNet,iva_importe:nextVat,precio_total:nextTotal}
  const released=releasedRoomIds(baseItem),activeIds=unique(ids),activeSet=new Set(activeIds),baseDetails=Array.isArray(baseItem?.habitaciones_detalle)?baseItem.habitaciones_detalle:[]
  const historyDetails=baseDetails.filter(detail=>{const id=String(detail?.habitacion_id||"");return id&&released.has(id)&&!activeSet.has(id)})
  const persistedDetails=[...(details||[]),...historyDetails],persistedIds=unique([...activeIds,...historyDetails.map(detail=>detail?.habitacion_id)])
  const patch={habitacion_id:Number(activeIds[0]),habitaciones_ids:persistedIds.map(Number),telefono_huesped:draft.phone.trim()||null,regimen:draft.regimen.trim()||null,cantidad_huespedes:Math.max(1,Number(draft.guests)||1),habitaciones_detalle:persistedDetails,tarifa_noche:effectiveNightly,noches:newNights,early_checkin:Boolean(draft.earlyCheckin),early_checkin_importe:nextEarly,late_checkout:Boolean(draft.lateCheckout),late_checkout_importe:nextLate,...financialPatch}
  // Do not fire the financial room-move triggers when editing guest metadata.
  for(const key of ["habitacion_id","tarifa_noche","noches"]){if(Number(patch[key])===Number(baseItem[key]))delete patch[key]}
  const oldIds=unique(baseItem.habitaciones_ids||[baseItem.habitacion_id]).sort(),newIds=persistedIds.slice().sort()
  if(JSON.stringify(oldIds)===JSON.stringify(newIds))delete patch.habitaciones_ids
  return patch
}

export function buildEditedRoomDetails({selectedRooms,draft,rateOverride,baseItem,item,roomChanged,assignedRooms,currentRoom}){return selectedRooms.map(room=>{const id=String(room.id),assignment=draft.roomAssignments?.[id]||{},previous=(baseItem.habitaciones_detalle||[]).find(value=>String(value?.habitacion_id)===id)||{},rooming={matrimonial:Math.max(0,Number(assignment.matrimonial)||0),individual:Math.max(0,Number(assignment.individual)||0)};return{...previous,habitacion_id:Number(room.id),nombre:room.nombre,categoria_asignada:room.tipo||"Habitación",categoria_vendida:(baseItem!==item&&roomChanged&&assignment.soldAs===(initialReservationEditDraft(item,assignedRooms).roomAssignments[String(item.habitacion_id)]?.soldAs||currentRoom?.tipo))?previous.categoria_vendida||assignment.soldAs:assignment.soldAs||previous.categoria_vendida||room.tipo||"Habitación",huespedes:Math.max(0,Number(assignment.guests)||0),tarifa_noche:rateOverride!=null&&selectedRooms.length===1?Number(rateOverride):Math.max(0,Number(assignment.rate??previous.tarifa_noche??room.precio)||0),rooming}})}
