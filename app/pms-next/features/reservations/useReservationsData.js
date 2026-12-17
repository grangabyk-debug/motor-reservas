"use client"

import{useCallback,useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{paidByReservation}from"../../../pms-shared/core/paymentStatus.mjs"

const PAGE_SIZE=200
const roomIds=item=>[...new Set([item?.habitacion_id,...(item?.habitaciones_ids||[])].filter(Boolean).map(Number))]
const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||""))
const roomDetail=(item,roomId)=>(Array.isArray(item?.habitaciones_detalle)?item.habitaciones_detalle:[]).find(row=>Number(row?.habitacion_id)===Number(roomId))||{}
const roomStart=(item,roomId)=>{const value=roomDetail(item,roomId)?.fecha_entrada;return validDate(value)?value:item?.fecha_entrada}
const roomPlannedEnd=(item,roomId)=>{const value=roomDetail(item,roomId)?.fecha_salida;return validDate(value)?value:item?.fecha_salida}
const roomCheckoutDate=(item,roomId)=>{const value=item?.room_checkout_dates?.[String(roomId)];return validDate(value)?String(value):""}
const effectiveRoomEnd=(item,roomId)=>{const planned=roomPlannedEnd(item,roomId),release=roomCheckoutDate(item,roomId);return release&&release<planned?release:planned}

export default function useReservationsData(propertyId,{completeHistory=false}={}){
  const[reservations,setReservations]=useState([])
  const[rooms,setRooms]=useState([])
  const[payments,setPayments]=useState([])
  const[loading,setLoading]=useState(true)
  const[loadingMore,setLoadingMore]=useState(false)
  const[hasMore,setHasMore]=useState(false)
  const[error,setError]=useState("")
  const pageRef=useRef(0),historyRun=useRef(0)

  const fetchPage=useCallback(async(page,{replace=false}={})=>{
    if(!propertyId)return
    const from=page*PAGE_SIZE,to=from+PAGE_SIZE-1
    const resQuery=supabase.from("reservas").select("id,planning_pending_rooms,numero_reserva,nombre_huesped,email_huesped,telefono_huesped,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,fecha_entrada,fecha_salida,estado,no_show,no_show_at,no_show_release_date,no_show_penalty_amount,no_show_penalty_status,no_show_note,garantia_tipo,garantia_marca,garantia_ultimos4,canal_reserva,codigo_canal,precio_total,precio_sin_impuestos_nacionales,iva_porcentaje,iva_importe,impuestos_desglosados,condicion_iva_huesped,subtotal,descuento_tipo,descuento_valor,descuento_importe,descuento_motivo,descuento_origen,tarifa_noche,noches,moneda,cantidad_huespedes,guest_profile_id,notas,created_at,tipo_estadia,servicios,mascotas_total,cochera_total,extra,extra_descripcion,early_checkin_importe,late_checkout_importe,regimen,hora_llegada_estimada,hora_salida_estimada,pais_huesped,nacionalidad_huesped,tipo_documento_huesped,dni_huesped,cancellation_policy_id,cancellation_policy_snapshot,cancelled_at,cancellation_penalty_amount,cancellation_penalty_status,cancellation_note,merged_into_id,merged_at,merge_note").eq("property_id",propertyId).neq("estado","fusionada").order("created_at",{ascending:false}).range(from,to)
    const roomQuery=replace?supabase.from("habitaciones").select("id,nombre,tipo,capacidad,precio,estado,activa").eq("property_id",propertyId).order("nombre"):Promise.resolve({data:null,error:null})
    const[resRes,roomRes]=await Promise.all([resQuery,roomQuery])
    if(resRes.error)throw resRes.error;if(roomRes.error)throw roomRes.error
    const pageReservations=resRes.data||[],ids=pageReservations.map(item=>item.id)
    let pagePayments=[]
    if(ids.length){const payRes=await supabase.from("pagos").select("id,reserva_id,monto,estado,refunded_amount,moneda,metodo,nota,source,referencia,created_at").eq("property_id",propertyId).in("reserva_id",ids).order("created_at",{ascending:false});if(payRes.error)throw payRes.error;pagePayments=payRes.data||[]}
    setReservations(current=>replace?pageReservations:[...current,...pageReservations]);setPayments(current=>replace?pagePayments:[...current,...pagePayments]);if(replace)setRooms(roomRes.data||[]);setHasMore(pageReservations.length===PAGE_SIZE);pageRef.current=page
  },[propertyId])

  const load=useCallback(async()=>{
    if(!propertyId)return
    const run=++historyRun.current,active=()=>historyRun.current===run
    setLoading(true);setError("");pageRef.current=0
    if(completeHistory)setHasMore(true)
    try{
      if(!completeHistory){await fetchPage(0,{replace:true});return}
      // Keyset traversal over the authorized property, not an offset over a changing list.
      const all=[],allPayments=[],allRooms=[]
      let roomCursor=null
      for(;;){
        let q=supabase.from("habitaciones").select("id,nombre,tipo,capacidad,precio,estado,activa").eq("property_id",propertyId).order("id").limit(PAGE_SIZE)
        if(roomCursor!==null)q=q.gt("id",roomCursor)
        const result=await q;if(!active())return;if(result.error)throw result.error
        const rows=result.data||[];if(!rows.length)break;allRooms.push(...rows);roomCursor=rows.at(-1).id
      }
      let cursor=null
      for(;;){
        let q=supabase.from("reservas").select("id,planning_pending_rooms,numero_reserva,nombre_huesped,email_huesped,telefono_huesped,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,fecha_entrada,fecha_salida,estado,no_show,no_show_at,no_show_release_date,no_show_penalty_amount,no_show_penalty_status,no_show_note,garantia_tipo,garantia_marca,garantia_ultimos4,canal_reserva,codigo_canal,precio_total,precio_sin_impuestos_nacionales,iva_porcentaje,iva_importe,impuestos_desglosados,condicion_iva_huesped,subtotal,descuento_tipo,descuento_valor,descuento_importe,descuento_motivo,descuento_origen,tarifa_noche,noches,moneda,cantidad_huespedes,guest_profile_id,notas,created_at,tipo_estadia,servicios,mascotas_total,cochera_total,extra,extra_descripcion,early_checkin_importe,late_checkout_importe,regimen,hora_llegada_estimada,hora_salida_estimada,pais_huesped,nacionalidad_huesped,tipo_documento_huesped,dni_huesped,cancellation_policy_id,cancellation_policy_snapshot,cancelled_at,cancellation_penalty_amount,cancellation_penalty_status,cancellation_note,merged_into_id,merged_at,merge_note").eq("property_id",propertyId).neq("estado","fusionada").order("id",{ascending:false}).limit(PAGE_SIZE)
        if(cursor!==null)q=q.lt("id",cursor)
        const result=await q;if(!active())return;if(result.error)throw result.error
        const rows=result.data||[];if(!rows.length)break
        all.push(...rows);cursor=rows.at(-1).id
        let payCursor=null
        for(;;){
          let pq=supabase.from("pagos").select("id,reserva_id,monto,estado,refunded_amount,moneda,metodo,nota,source,referencia,created_at").eq("property_id",propertyId).in("reserva_id",rows.map(row=>row.id)).order("id").limit(PAGE_SIZE)
          if(payCursor!==null)pq=pq.gt("id",payCursor)
          const pay=await pq;if(!active())return;if(pay.error)throw pay.error
          const payments=pay.data||[];if(!payments.length)break
          allPayments.push(...payments);payCursor=payments.at(-1).id
        }
      }
      if(active()){setReservations(all);setRooms(allRooms);setPayments(allPayments);setHasMore(false)}
    }catch(err){if(active())setError(err?.message||"No se pudieron cargar las reservas.")}
    finally{if(active())setLoading(false)}
  },[propertyId,fetchPage,completeHistory])
  useEffect(()=>{load();return()=>{historyRun.current++}},[load])
  useEffect(()=>{if(typeof window==="undefined")return;const refresh=()=>load();window.addEventListener("hl:pms-reservation-updated",refresh);window.addEventListener("hl:pms-payment-updated",refresh);return()=>{window.removeEventListener("hl:pms-reservation-updated",refresh);window.removeEventListener("hl:pms-payment-updated",refresh)}},[load])
  const loadMore=useCallback(async()=>{if(completeHistory){if(!loading)await load();return}if(!propertyId||loading||loadingMore||!hasMore)return;setLoadingMore(true);setError("");try{await fetchPage(pageRef.current+1)}catch(err){setError(err?.message||"No se pudo cargar más historial.")}finally{setLoadingMore(false)}},[propertyId,loading,loadingMore,hasMore,fetchPage,completeHistory,load])

  const paymentByReservation=useMemo(()=>paidByReservation(payments),[payments])
  const notifyUpdate=id=>{if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("hl:pms-reservation-updated",{detail:{reservationId:Number(id)}}))}
  const confirmPendingReservation=useCallback(async(id,expectedStatus)=>{if(!["pendiente","tentativa"].includes(expectedStatus))throw Error("La reserva no está pendiente de confirmación.");const{data,error}=await supabase.from("reservas").update({estado:"confirmada"}).eq("id",id).eq("property_id",propertyId).eq("estado",expectedStatus).or("no_show.is.null,no_show.eq.false").select().single();if(error)throw error;setReservations(list=>list.map(item=>item.id===data.id?{...item,...data}:item));notifyUpdate(id);return data},[propertyId])
  const updateReservation=useCallback(async(id,patch)=>{const{data,error:updateError}=await supabase.from("reservas").update(patch).eq("id",id).eq("property_id",propertyId).select().single();if(updateError)throw updateError;setReservations(list=>list.map(item=>item.id===data.id?{...item,...data}:item));notifyUpdate(id);return data},[propertyId])
  const previewMove=useCallback(async({reservationId,roomId,start,end})=>{
    const target=rooms.find(room=>Number(room.id)===Number(roomId))
    if(!target||target.activa===false)return{ok:false,message:"La habitación seleccionada ya no está activa."}
    if(["mantenimiento","fuera_servicio"].includes(String(target.estado||"").toLowerCase()))return{ok:false,message:`La habitación ${target.nombre} está fuera de servicio.`}
    if(!start||!end||end<=start)return{ok:false,message:"La fecha de salida tiene que ser posterior a la entrada."}
    const[resRes,blockRes]=await Promise.all([
      supabase.from("reservas").select("id,numero_reserva,nombre_huesped,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,fecha_entrada,fecha_salida,estado,no_show").eq("property_id",propertyId).neq("id",Number(reservationId)).neq("estado","cancelada").neq("estado","fusionada").eq("no_show",false).lt("fecha_entrada",end).gt("fecha_salida",start),
      supabase.from("bloqueos").select("id,habitacion_id,fecha_desde,fecha_hasta,motivo").eq("property_id",propertyId).eq("habitacion_id",Number(roomId)).lt("fecha_desde",end).gt("fecha_hasta",start),
    ])
    if(resRes.error)throw resRes.error;if(blockRes.error)throw blockRes.error
    const numericRoom=Number(roomId),conflict=(resRes.data||[]).find(row=>roomIds(row).includes(numericRoom)&&roomStart(row,numericRoom)<end&&effectiveRoomEnd(row,numericRoom)>start)
    if(conflict)return{ok:false,message:`No se puede aplicar el cambio: la habitación ${target.nombre} está ocupada por ${conflict.nombre_huesped||conflict.numero_reserva||"otra reserva"} entre ${roomStart(conflict,numericRoom)} y ${effectiveRoomEnd(conflict,numericRoom)}.`}
    const block=(blockRes.data||[])[0]
    if(block)return{ok:false,message:`No se puede aplicar el cambio: la habitación ${target.nombre} tiene un bloqueo${block.motivo?` (${block.motivo})`:""} durante esas fechas.`}
    return{ok:true,targetRoom:target}
  },[propertyId,rooms])
  const addRoomToReservation=useCallback(async payload=>{const{data,error:rpcError}=await supabase.rpc("hl_add_room_to_reservation_atomic",{p_reservation_id:Number(payload.reservationId),p_room:payload});if(rpcError)throw rpcError;setReservations(list=>list.map(item=>Number(item.id)===Number(data.id)?{...item,...data}:item));notifyUpdate(data.id);if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail:{title:"Habitación añadida",message:`La nueva estadía quedó dentro de la reserva ${data.numero_reserva||data.id} y ya impacta en el Planning.`}}));return data},[])
  const mergeReservations=useCallback(async(primaryId,secondaryId)=>{const{data,error:rpcError}=await supabase.rpc("hl_merge_reservations_atomic",{p_primary_id:Number(primaryId),p_secondary_id:Number(secondaryId)});if(rpcError)throw rpcError;await load();notifyUpdate(primaryId);if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail:{title:"Reservas fusionadas",message:`La reserva ${secondaryId} quedó consolidada dentro de ${data?.numero_reserva||primaryId}, incluido su folio y sus pagos.`}}));return data},[load])
  const moveReservation=useCallback(async({reservationId,roomId,start,end,reprice=false})=>{const{data,error:rpcError}=await supabase.rpc("hl_planning_move_reservation_priced_atomic",{p_reserva_id:Number(reservationId),p_habitacion_id:Number(roomId),p_fecha_entrada:start,p_fecha_salida:end,p_reprice:Boolean(reprice)});if(rpcError)throw rpcError;setReservations(list=>list.map(item=>Number(item.id)===Number(data.id)?{...item,...data}:item));notifyUpdate(data.id);return data},[])
  const checkin=useCallback(async (id,confirmedDirty=false,selectedRooms=null)=>{if(selectedRooms!==null&&(!Array.isArray(selectedRooms)||!selectedRooms.length))throw Error("Seleccioná al menos una habitación.");const{data,error:rpcError}=await supabase.rpc(selectedRooms===null?"hl_checkin_reservation_confirmed":"hl_checkin_reservation_rooms_confirmed",{p_reserva_id:Number(id),p_confirm_dirty:Boolean(confirmedDirty),...(selectedRooms===null?{}:{p_room_ids:selectedRooms})});if(rpcError)throw rpcError;setReservations(list=>list.map(item=>item.id===data.id?{...item,...data}:item));notifyUpdate(id);return data},[])
  const checkout=useCallback(async id=>{const{data,error:rpcError}=await supabase.rpc("hl_checkout_reservation_atomic",{p_reserva_id:Number(id)});if(rpcError)throw rpcError;setReservations(list=>list.map(item=>item.id===data.id?{...item,...data}:item));notifyUpdate(id);return data},[])
  const markNoShow=useCallback(async(id,{releaseDate,penaltyAmount=0,penaltyStatus="none",note=""}={})=>{const{data,error:rpcError}=await supabase.rpc("hl_mark_no_show_atomic",{p_reserva_id:Number(id),p_release_date:releaseDate||null,p_penalty_amount:Number(penaltyAmount)||0,p_penalty_status:penaltyStatus||"none",p_note:note||null});if(rpcError)throw rpcError;setReservations(list=>list.map(item=>Number(item.id)===Number(data.id)?{...item,...data}:item));notifyUpdate(id);return data},[])
  const restoreNoShow=useCallback(async(id,note="")=>{const{data,error:rpcError}=await supabase.rpc("hl_restore_no_show_atomic",{p_reserva_id:Number(id),p_note:note||null});if(rpcError)throw rpcError;setReservations(list=>list.map(item=>Number(item.id)===Number(data.id)?{...item,...data}:item));notifyUpdate(id);return data},[])
  const cancelReservation=useCallback(async(id,{penaltyStatus="none",note=""}={})=>{const{data,error:rpcError}=await supabase.rpc("hl_cancel_reservation_policy_atomic",{p_reserva_id:Number(id),p_penalty_status:penaltyStatus||"none",p_note:note||null});if(rpcError)throw rpcError;setReservations(list=>list.map(item=>Number(item.id)===Number(data.id)?{...item,...data}:item));notifyUpdate(id);return data},[])

  return{reservations,rooms,payments,paymentByReservation,loading,loadingMore,hasMore,error,setError,load,loadMore,confirmPendingReservation,updateReservation,previewMove,addRoomToReservation,mergeReservations,moveReservation,checkin,checkout,markNoShow,restoreNoShow,cancelReservation}
}
