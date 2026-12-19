"use client"

import{holdFor,reserveCategory}from"./starterStay.mjs"
import{saveConsecutive,checkSegmentPrice}from"./consecutiveStayModel.mjs"
import{recordChildren}from"./childOccupancy.mjs"
import{validatePlans,applyPrices}from"./roomPlanModel.mjs"
import{explicitPolicy,policyTermsKey}from"./reservationPolicyReview.mjs"
import{extraQuote,extrasAllowed}from"./reservationExtrasModel.mjs"
import{guestSelectionPayload}from"./guestSelectionModel.mjs"
import{guestDetailsPayload,guestComposition}from"./reservationGuestModel.mjs"
import{useCallback,useEffect,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{calendarIndex,resolveNight,isNightExtension,reservationRateIssue}from"../rates/rateMatrixModel.mjs"
import{finalFromBookedNet,operationalMoney}from"../../core/operationalPrices.mjs"
import{readCalendar,allRateRows}from"../rates/rateWorkspaceData"
import{validStayRange,unavailableRoomIds}from"./reservationAvailability.mjs"
import{attachPayments}from"./planningPayment"
import{attachBedConfigs,validRooming}from"../../../../lib/bookingBeds.mjs"
import{normalizeTaxSettings,roundInternalPrice,roundPrice}from"../../core/priceTax"

const DAY=86400000
const nightsBetween=(start,end)=>Math.max(1,Math.round((new Date(`${end}T12:00:00`)-new Date(`${start}T12:00:00`))/DAY))
const money=(value,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:0}).format(Number(value)||0)
function toast(detail){if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail}))}
const uniqueNumeric=values=>[...new Set((values||[]).filter(value=>value!==null&&value!==undefined&&value!=="").map(Number).filter(value=>Number.isSafeInteger(value)&&value>0))]
const reservationRooms=item=>uniqueNumeric([...(item?._reservation_room_ids||[]),item?.habitacion_id,...(item?.habitaciones_ids||[])])
const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||""))
const roomDetail=(item,roomId)=>(Array.isArray(item?.habitaciones_detalle)?item.habitaciones_detalle:[]).find(row=>Number(row?.habitacion_id)===Number(roomId))||{}
const roomStart=(item,roomId)=>{const value=roomDetail(item,roomId)?.fecha_entrada;return validDate(value)?String(value):item?.fecha_entrada}
const roomPlannedEnd=(item,roomId)=>{const value=roomDetail(item,roomId)?.fecha_salida;return validDate(value)?String(value):item?.fecha_salida}
const roomCheckoutDate=(item,roomId)=>{const value=item?.room_checkout_dates?.[String(roomId)];return validDate(value)?String(value):""}
const effectiveRoomEnd=(item,roomId)=>{const planned=roomPlannedEnd(item,roomId),release=roomCheckoutDate(item,roomId);return release&&release<planned?release:planned}
const stayDateKeys=(start,end)=>{const result=[],cursor=new Date(`${start}T12:00:00`),limit=new Date(`${end}T12:00:00`);while(cursor<limit){result.push(cursor.toISOString().slice(0,10));cursor.setDate(cursor.getDate()+1)}return result}
const planningSegments=rows=>(rows||[]).flatMap(item=>{
  const ids=reservationRooms(item);if(!ids.length)return[item]
  return ids.flatMap(id=>{const start=roomStart(item,id),end=effectiveRoomEnd(item,id),detail=roomDetail(item,id);if(!start||!end||end<=start)return[];return[{...item,habitacion_id:id,habitaciones_ids:[id],fecha_entrada:start,fecha_salida:end,_reservation_room_ids:ids,_room_detail:detail,_room_segment:true,_room_checkout_date:roomCheckoutDate(item,id)||null}]})
})
const policySnapshot=policy=>policy?{id:policy.id,code:policy.code,name:policy.name,description:policy.description,policy_type:policy.policy_type,language:policy.language,currency:policy.currency,cancellation_rules:policy.cancellation_rules||[],no_show_rule:policy.no_show_rule||{charge_type:"none",value:0},early_checkout_rule:policy.early_checkout_rule||{charge_type:"none",value:0},prepayment_required:Boolean(policy.prepayment_required),prepayment_percent:Number(policy.prepayment_percent)||0,captured_at:new Date().toISOString()}:{}
const DISCOUNT_REASON_LABELS={group:"Grupo / varias habitaciones",long_stay:"Estadía prolongada",promotion:"Promoción comercial",commercial:"Acuerdo comercial",loyalty:"Fidelización",courtesy:"Cortesía",other:"Otro"}

export default function usePlanningData(propertyId,windowStart,windowEndExclusive){
  const[rooms,setRooms]=useState([]),[reservations,setReservations]=useState([]),[blocks,setBlocks]=useState([]),[cancellationPolicies,setCancellationPolicies]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState("")
  const scope=propertyId+":"+windowStart+":"+windowEndExclusive,scopeRef=useRef(scope),revision=useRef(0)
  scopeRef.current=scope
  const load=useCallback(async(silent=false)=>{
    if(!propertyId||!windowStart||!windowEndExclusive||scopeRef.current!==scope)return;const token=++revision.current,live=()=>scopeRef.current===scope&&revision.current===token;if(!silent)setLoading(true);setError("")
    try{
      const[roomRes,resRes,floorRes,paymentRes,policyRes,blockRes,typeRes]=await Promise.all([
        supabase.from("habitaciones").select("id,nombre,tipo,capacidad,precio,estado,activa,sort_order,housekeeping_zone,floor_id,room_type_id,bed_configuration").eq("property_id",propertyId).eq("activa",true),
        supabase.from("reservas").select("id,planning_revision,planning_pending_rooms,numero_reserva,nombre_huesped,email_huesped,telefono_huesped,created_at,hora_llegada_estimada,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,fecha_entrada,fecha_salida,estado,tarifa_noche,precio_total,precio_sin_impuestos_nacionales,iva_porcentaje,iva_importe,impuestos_desglosados,condicion_iva_huesped,moneda,canal_reserva,cantidad_huespedes,no_show,tipo_estadia,notas,cancellation_policy_id,cancellation_policy_snapshot,early_checkin,early_checkin_importe,late_checkout,late_checkout_importe").eq("property_id",propertyId).neq("estado","cancelada").lt("fecha_entrada",windowEndExclusive).gte("fecha_salida",windowStart).order("fecha_entrada"),
        supabase.from("hotel_floors").select("id,name,sort_order,active").eq("property_id",propertyId).eq("active",true).order("sort_order"),
        supabase.from("pagos").select("id,reserva_id,monto,moneda,estado,created_at").eq("property_id",propertyId).eq("estado","confirmado"),
        supabase.from("hotel_cancellation_policies").select("id,code,name,description,policy_type,language,currency,cancellation_rules,no_show_rule,early_checkout_rule,prepayment_required,prepayment_percent,active,is_default").eq("property_id",propertyId).eq("active",true).order("is_default",{ascending:false}).order("name"),
        supabase.from("bloqueos").select("id,habitacion_id,fecha_desde,fecha_hasta,motivo,detalle").eq("property_id",propertyId).lt("fecha_desde",windowEndExclusive).gt("fecha_hasta",windowStart).order("fecha_desde"),
        supabase.from("hotel_room_types").select("id,bed_configuration").eq("property_id",propertyId),
      ])
      if(roomRes.error)throw roomRes.error;if(resRes.error)throw resRes.error;if(floorRes.error)throw floorRes.error;if(policyRes.error)throw policyRes.error;if(blockRes.error)throw blockRes.error;if(typeRes.error)throw typeRes.error
      const floorById=new Map((floorRes.data||[]).map(floor=>[String(floor.id),floor])),roomRows=attachBedConfigs(roomRes.data,typeRes.data).map(room=>{const floor=floorById.get(String(room.floor_id||""));return{...room,floor_name:floor?.name||"Sin piso",floor_sort:Number(floor?.sort_order??999)}}).sort((a,b)=>a.floor_sort-b.floor_sort||Number(a.sort_order||0)-Number(b.sort_order||0)||String(a.nombre).localeCompare(String(b.nombre),"es",{numeric:true})),enriched=attachPayments(planningSegments(resRes.data||[]),paymentRes.error?[]:paymentRes.data||[])
      if(!live())return;setRooms(roomRows);setReservations(enriched);setBlocks(blockRes.data||[]);setCancellationPolicies(policyRes.data||[])
    }catch(err){if(live())setError(err?.message||"No se pudo cargar el Planning.")}finally{if(live())setLoading(false)}
  },[propertyId,windowStart,windowEndExclusive,scope])
  useEffect(()=>{load()},[load])
  useEffect(()=>{if(typeof window==="undefined")return;const refresh=()=>load(true);window.addEventListener("hl:pms-room-status-updated",refresh);window.addEventListener("hl:property-settings-updated",refresh);window.addEventListener("focus",refresh);window.addEventListener("hl:pms-payment-updated",refresh);window.addEventListener("hl:pms-reservation-updated",refresh);window.addEventListener("hl:pms-cancellation-policies-updated",refresh);return()=>{window.removeEventListener("hl:pms-room-status-updated",refresh);window.removeEventListener("hl:property-settings-updated",refresh);window.removeEventListener("focus",refresh);window.removeEventListener("hl:pms-payment-updated",refresh);window.removeEventListener("hl:pms-reservation-updated",refresh);window.removeEventListener("hl:pms-cancellation-policies-updated",refresh)}},[load])
  useEffect(()=>{if(!propertyId)return;let timer=null;const refresh=()=>{if(timer)clearTimeout(timer);timer=setTimeout(()=>load(true),70)},channel=supabase.channel(`hl-planning-live-${propertyId}`).on("postgres_changes",{event:"*",schema:"public",table:"habitaciones",filter:`property_id=eq.${propertyId}`},refresh).on("postgres_changes",{event:"*",schema:"public",table:"hotel_room_types",filter:`property_id=eq.${propertyId}`},refresh).on("postgres_changes",{event:"*",schema:"public",table:"reservas",filter:`property_id=eq.${propertyId}`},refresh).on("postgres_changes",{event:"*",schema:"public",table:"pagos",filter:`property_id=eq.${propertyId}`},refresh).on("postgres_changes",{event:"*",schema:"public",table:"hotel_cancellation_policies",filter:`property_id=eq.${propertyId}`},refresh).on("postgres_changes",{event:"*",schema:"public",table:"bloqueos",filter:`property_id=eq.${propertyId}`},refresh).subscribe();return()=>{if(timer)clearTimeout(timer);supabase.removeChannel(channel)}},[propertyId,load])

  const moveReservation=useCallback(async({reservationId,roomId,start,end,reprice=false})=>{
    const numericId=Number(reservationId),numericRoom=Number(roomId),previous=reservations.find(item=>Number(item.id)===numericId);if(!previous)throw new Error("No encontramos la reserva en el Planning actual.")
    const oldNights=nightsBetween(previous.fecha_entrada,previous.fecha_salida),newNights=nightsBetween(start,end),optimistic={...previous,habitacion_id:numericRoom,habitaciones_ids:[numericRoom],fecha_entrada:start,fecha_salida:end,noches:newNights};setReservations(list=>list.map(item=>Number(item.id)===numericId?optimistic:item).filter(item=>item.fecha_entrada<windowEndExclusive&&item.fecha_salida>windowStart));setError("")
    try{const extension=isNightExtension(previous,numericRoom,start,end),{data,error:rpcError}=extension?await supabase.rpc("hl_extend_reservation_room_atomic",{p_reserva_id:numericId,p_room_id:numericRoom,p_new_end:end}):await supabase.rpc("hl_planning_move_reservation_priced_atomic",{p_reserva_id:numericId,p_habitacion_id:numericRoom,p_fecha_entrada:start,p_fecha_salida:end,p_reprice:Boolean(reprice)});if(rpcError)throw rpcError;await load(true);const oldRoomData=rooms.find(room=>Number(room.id)===Number(previous.habitacion_id)),newRoomData=rooms.find(room=>Number(room.id)===numericRoom),oldRoom=oldRoomData?.nombre||previous.habitacion_id,newRoom=newRoomData?.nombre||numericRoom,roomChanged=Number(previous.habitacion_id)!==numericRoom,startChanged=previous.fecha_entrada!==start,durationChanged=oldNights!==newNights,categoryChanged=roomChanged&&String(oldRoomData?.tipo||"")!==String(newRoomData?.tipo||""),oldRate=Number(previous.tarifa_noche)||0,newRate=Number(data?.tarifa_noche)||0,currency=data?.moneda||previous.moneda||"ARS",direction=Number(newRoomData?.precio||0)>Number(oldRoomData?.precio||0)?"Upgrade":Number(newRoomData?.precio||0)<Number(oldRoomData?.precio||0)?"Downgrade":"Cambio de categoría";let message="Cambio guardado en el Planning.";if(categoryChanged)message=`${direction}: ${oldRoom} (${oldRoomData?.tipo||"sin categoría"}) → ${newRoom} (${newRoomData?.tipo||"sin categoría"}) · ${reprice&&oldRate!==newRate?`tarifa ${operationalMoney(finalFromBookedNet(oldRate,previous),currency)} → ${operationalMoney(finalFromBookedNet(newRate,data),currency)}`:"tarifa original mantenida"}.`;else if(roomChanged&&startChanged)message=`Habitación ${oldRoom} → ${newRoom} · nueva entrada ${start}${reprice&&oldRate!==newRate?` · tarifa ${operationalMoney(finalFromBookedNet(oldRate,previous),currency)} → ${operationalMoney(finalFromBookedNet(newRate,data),currency)}`:""}.`;else if(roomChanged)message=`Habitación ${oldRoom} → ${newRoom}${reprice&&oldRate!==newRate?` · tarifa ${operationalMoney(finalFromBookedNet(oldRate,previous),currency)} → ${operationalMoney(finalFromBookedNet(newRate,data),currency)}`:""}.`;else if(startChanged)message=`Reserva movida a ${start}.`;if(!(durationChanged&&!roomChanged&&!startChanged))toast({title:"Planning actualizado",message});if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("hl:pms-reservation-updated",{detail:{reservationId:numericId}}));return data}catch(err){await load(true);toast({tone:"error",title:"Cambio revertido",message:"El servidor no pudo confirmar el movimiento y el Planning volvió al estado anterior.",duration:4200});throw err}
  },[reservations,rooms,windowStart,windowEndExclusive,load])

  const createReservation=useCallback(async booking=>{
    async function prepare(draft){
    const{data:userData,error:userError}=await supabase.auth.getUser();if(userError)throw userError
    if(draft.guestProfileId){const r=await supabase.from("hotel_guest_profiles").select("id,full_name,status").eq("property_id",propertyId).eq("id",draft.guestProfileId).is("merged_into_id",null).maybeSingle();if(r.error)throw r.error;if(!r.data||r.data.status==="restricted"||r.data.full_name!==draft.guestProfileName)throw Error("El perfil vinculado cambió o está restringido. Volvé a elegir el huésped.");}
    const roomIds=uniqueNumeric(draft.roomIds?.length?draft.roomIds:[draft.roomId]);if(!roomIds.length||roomIds.length>5)throw new Error("Elegí entre una y cinco habitaciones.");if(!validStayRange(draft.start,draft.end)||nightsBetween(draft.start,draft.end)>365)throw Error("Revisá las fechas (máximo 365 noches).")
    const selectedRooms=roomIds.map(id=>rooms.find(room=>Number(room.id)===id)).filter(Boolean);if(selectedRooms.length!==roomIds.length)throw new Error("Hay una habitación seleccionada que ya no está disponible en esta propiedad.")
    const displayedPolicy=explicitPolicy(cancellationPolicies,draft.cancellationPolicyId);if(!displayedPolicy)throw Error("Elegí una política de cancelación activa antes de crear la reserva.");const{data:policy,error:policyError}=await supabase.from("hotel_cancellation_policies").select("id,code,name,description,policy_type,language,currency,cancellation_rules,no_show_rule,early_checkout_rule,prepayment_required,prepayment_percent,active,is_default").eq("property_id",propertyId).eq("id",displayedPolicy.id).eq("active",true).maybeSingle();if(policyError)throw policyError;if(!policy||policyTermsKey(policy)!==policyTermsKey(displayedPolicy)){await load(true);throw Error("La política cambió. Revisá las condiciones antes de confirmar de nuevo.")}
    const dates=stayDateKeys(draft.start,draft.end)
    if(booking.splitStay)await checkSegmentPrice(supabase,propertyId,draft,roomIds)
    const plans=await validatePlans(supabase,propertyId,draft,roomIds,policy)
    const [conflicts,blocks,freshRooms,freshTypes,calendarRows]=await Promise.all([
      allRateRows(()=>supabase.from("reservas").select("id,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,fecha_entrada,fecha_salida,estado,no_show").eq("property_id",propertyId).neq("estado","cancelada").lt("fecha_entrada",draft.end).gt("fecha_salida",draft.start)),
      allRateRows(()=>supabase.from("bloqueos").select("id,habitacion_id,fecha_desde,fecha_hasta").eq("property_id",propertyId).in("habitacion_id",roomIds).lt("fecha_desde",draft.end).gt("fecha_hasta",draft.start)),
      allRateRows(()=>supabase.from("habitaciones").select("id,nombre,tipo,capacidad,activa,estado,room_type_id,bed_configuration").eq("property_id",propertyId).eq("activa",true)),
      allRateRows(()=>supabase.from("hotel_room_types").select("id,bed_configuration").eq("property_id",propertyId)),
      readCalendar(propertyId,draft.start,draft.end)
    ])
    const occupied=unavailableRoomIds(conflicts,blocks,draft.start,draft.end),inventory=attachBedConfigs(freshRooms,freshTypes).filter(room=>roomIds.includes(Number(room.id))),index=calendarIndex(freshRooms,calendarRows)
    if(inventory.length!==roomIds.length)throw Error("Cambió el inventario de habitaciones. Volvé a seleccionar las unidades.")
    const issueLabels={stop_sell:"Venta cerrada",cta:"Entrada cerrada",ctd:"Salida cerrada",min_stay:"Estadía mínima",missing:"Falta tarifa",changed:"Cambió la tarifa",invalid:"Fechas inválidas"}
    for(const room of inventory){
      if(["fuera_servicio","mantenimiento"].includes(room.estado))throw Error("La habitación "+room.nombre+" está fuera de servicio.");if(occupied.has(String(room.id)))throw Error("La habitación "+room.nombre+" ya no está disponible para la estadía.")
      const assignment=draft.roomAssignments?.[String(room.id)]
      if(!assignment||!validRooming(room,assignment.guests,assignment))throw Error("Revisá el armado de camas de la habitación "+room.nombre+". La configuración física cambió o no es compatible.")
      const issue=reservationRateIssue(room,dates,index,draft.end,assignment,Boolean(draft.quoteId))
      if(issue)throw Error((issueLabels[issue]||"Restricción comercial")+" · "+room.nombre+". Volvé a consultar disponibilidad antes de confirmar.")
    }
    const roomAssignments=draft.roomAssignments||{},isGroup=roomIds.length>1,nights=nightsBetween(draft.start,draft.end),groupPricing=new Map();let groupTaxes=null
    if(isGroup){
      const settingsRes=await supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle();if(settingsRes.error)throw settingsRes.error
      for(const room of inventory){
        const assignment=roomAssignments[String(room.id)]||{}
        if(assignment.manualRate===true||draft.quoteId){const manualRate=Math.max(0,Number(assignment.rate)||0);groupPricing.set(Number(room.id),{rate:manualRate,total:roundInternalPrice(manualRate*nights),source:"manual"});continue}
        const values=dates.map(day=>resolveNight(room,day,index).price),missingIndex=values.findIndex(value=>value===null)
        if(missingIndex>=0)throw new Error(`Falta una tarifa configurada para la habitación ${room.nombre} el ${dates[missingIndex]}. Completala en Tarifas y disponibilidad antes de crear la reserva grupal.`)
        const roomTotal=values.reduce((sum,value)=>sum+value,0),average=roundInternalPrice(roomTotal/Math.max(1,dates.length));groupPricing.set(Number(room.id),{rate:average,total:roundInternalPrice(roomTotal),source:"calendar"})
      }
      groupTaxes=normalizeTaxSettings(settingsRes.data?.settings?.taxes||{})
    }

    const requestedGuests=Math.max(1,Number(draft.guests)||1),details=selectedRooms.map(room=>{const assignment=roomAssignments[String(room.id)]||{},resolved=groupPricing.get(Number(room.id));return{habitacion_id:Number(room.id),nombre:room.nombre,categoria_asignada:room.tipo||"Habitación",categoria_vendida:assignment.soldAs||room.tipo||"Habitación",huespedes:Math.max(0,Number(assignment.guests)||0),...(guestComposition(Math.max(0,Number(assignment.guests)||0),draft.roomMinors?.[String(room.id)])||{}),tarifa_noche:resolved?.rate??Math.max(0,Number(assignment.rate??room.precio)||0),fecha_entrada:draft.start,fecha_salida:draft.end,rooming:{matrimonial:Math.max(0,Number(assignment.matrimonial)||0),individual:Math.max(0,Number(assignment.individual)||0)}}}),assignedGuests=details.reduce((sum,item)=>sum+item.huespedes,0);if(assignedGuests!==requestedGuests)throw new Error(`Distribuí los ${requestedGuests} huésped${requestedGuests===1?"":"es"} entre las habitaciones seleccionadas antes de crear la reserva.`)
    applyPrices(details,plans,draft)
    const totalGuests=requestedGuests+recordChildren(draft,details),defaultRate=details.reduce((sum,item)=>sum+item.tarifa_noche,0),rate=isGroup||Object.keys(plans).length?roundInternalPrice(defaultRate):Number(draft.rate||defaultRate||0),subtotal=Object.keys(plans).length?roundInternalPrice(details.reduce((sum,item)=>sum+Number(plans[item.habitacion_id]?.net_total??groupPricing.get(item.habitacion_id)?.total??item.tarifa_noche*nights),0)):isGroup?roundInternalPrice([...groupPricing.values()].reduce((sum,item)=>sum+item.total,0)):rate*nights,discountType=draft.discountType||"none",discountValue=Math.max(0,Number(draft.discountValue)||0),discountAmount=discountType==="percent"?Math.min(subtotal,subtotal*Math.min(100,discountValue)/100):discountType==="amount"?Math.min(subtotal,discountValue):0,total=Math.max(0,subtotal-discountAmount),reasonKey=String(draft.discountReason||"").trim(),reasonDetail=String(draft.discountReasonDetail||"").trim();if(discountAmount>0&&!reasonKey)throw new Error("Indicá el motivo del descuento antes de crear la reserva.");if(discountAmount>0&&reasonKey==="other"&&!reasonDetail)throw new Error("Especificá el motivo del descuento.");const reasonLabel=DISCOUNT_REASON_LABELS[reasonKey]||reasonKey,discountReason=discountAmount>0?`${reasonLabel}${reasonDetail?` · ${reasonDetail}`:""}`:null
    let taxPayload={},finalTotal=total
    if(isGroup){const vatRate=groupTaxes?.enabled?Math.max(0,Number(groupTaxes.vat_rate)||0):0,vatAmount=groupTaxes?.enabled?roundPrice(total*vatRate/100):0;taxPayload={impuestos_desglosados:Boolean(groupTaxes?.enabled),iva_porcentaje:vatRate,precio_sin_impuestos_nacionales:total,iva_importe:vatAmount};finalTotal=roundPrice(total+vatAmount)}else{const hasTaxChoice=typeof draft.impuestosDesglosados==="boolean",vatRate=hasTaxChoice&&draft.impuestosDesglosados?Math.max(0,Number(draft.ivaPorcentaje)||0):0,vatAmount=hasTaxChoice&&draft.impuestosDesglosados?Math.round(total*vatRate)/100:0;taxPayload=hasTaxChoice?{impuestos_desglosados:draft.impuestosDesglosados,iva_porcentaje:vatRate,precio_sin_impuestos_nacionales:total,iva_importe:vatAmount}:{};finalTotal=total}
    const payload={property_id:propertyId,user_id:userData?.user?.id||null,habitacion_id:roomIds[0],habitaciones_ids:roomIds,habitaciones_detalle:details,fecha_entrada:draft.start,fecha_salida:draft.end,tipo_estadia:"overnight",nombre_huesped:draft.guest.trim(),...guestSelectionPayload(draft),...guestDetailsPayload(draft),telefono_huesped:draft.phone?.trim()||null,pais_huesped:draft.country?.trim()||null,cantidad_huespedes:totalGuests,canal_reserva:draft.channel||"Walk-in",codigo_canal:draft.voucher?.trim()||null,tarifa_noche:rate,noches:nights,subtotal,descuento_tipo:discountAmount>0?discountType:"none",descuento_valor:discountAmount>0?discountValue:0,descuento_importe:discountAmount,descuento_motivo:discountReason,descuento_origen:discountAmount>0?"manual":null,precio_total:finalTotal,moneda:draft.currency||"ARS",notas:draft.notes?.trim()||null,...taxPayload,cancellation_policy_id:policy.id,cancellation_policy_snapshot:policySnapshot(policy),mascotas:[],mascotas_total:0,servicios:[],pasajeros:[],vehiculos:0,cochera_total:0,estado:draft.status||"confirmada",no_show:false}
    return {payload,roomIds,selectedRooms,nights,discountAmount,discountType,discountValue,reasonLabel,policy}
    }
    if(booking.splitStay){const result=await saveConsecutive(booking,prepare,supabase);await load(true);return result}
    const draft=booking,{payload,roomIds,selectedRooms,nights,discountAmount,discountType,discountValue,reasonLabel,policy}=await prepare(draft)
    if(draft.deferRoom||holdFor(draft)){
     const result=await reserveCategory(supabase,draft,payload,roomIds,selectedRooms)
     await load(true)
     if(typeof window!=="undefined"){
      window.dispatchEvent(new CustomEvent("hl:pms-reservation-updated",{detail:{reservationId:result.id,propertyId}}))
      if(holdFor(draft))window.dispatchEvent(new CustomEvent("hl:group-stock",{detail:{propertyId}}))
     }
     return result
    }
    const hasExtras=Boolean(draft.extraLines?.length);if(hasExtras&&!extrasAllowed(draft,roomIds.length))throw Error("Esta reserva no admite extras iniciales; revisá la selección.");const extras=hasExtras?extraQuote(draft.extraLines,nights,draft.impuestosDesglosados?Math.max(0,Number(draft.ivaPorcentaje)||0):0):null;const{data,error:rpcError}=draft.quoteId?await supabase.rpc("hl_convert_starter_quote_atomic",{p_quote_id:draft.quoteId,p_reservation:{...payload,group_id:draft.groupId}}):hasExtras?await supabase.rpc("hl_create_reservation_with_products_v2",{p_reservation:payload,p_batch_id:crypto.randomUUID(),p_lines:extras.lines,p_expected_extra_total:extras.total}):await supabase.rpc("hl_create_reservation_atomic",{p_reservation:payload,p_payments:[]});if(rpcError)throw rpcError;await load(true);const names=selectedRooms.map(room=>room.nombre).join(", ");toast({title:roomIds.length>1?"Reserva grupal creada":"Reserva creada",message:`${draft.guest.trim()} · ${roomIds.length>1?`${roomIds.length} habitaciones (${names})`:`Habitación ${names}`} · ${nights} noche${nights===1?"":"s"}${discountAmount>0?` · descuento ${discountType==="percent"?`${discountValue}%`:money(discountAmount,draft.currency)} (${reasonLabel})`:""} · ${policy.name}.`});if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("hl:pms-reservation-updated",{detail:{reservationId:data.id}}));return data
  },[propertyId,rooms,cancellationPolicies,windowStart,windowEndExclusive,load])

  return{rooms,reservations,blocks,cancellationPolicies,loading,error,setError,load,moveReservation,createReservation}
}
