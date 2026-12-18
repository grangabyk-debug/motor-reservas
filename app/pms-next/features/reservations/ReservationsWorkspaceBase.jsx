"use client"
import {reservationOf,propertyRoute,viewOf,setPropertyPath} from "../../../../lib/propertyPaths.mjs"
import{confirmPms}from"../../core/pmsConfirm"
import{needsArrivalConfirmation,arrivalStatusAllowsCheckin}from"./reservationRoomArrivalModel.mjs"
import{confirmLeaveAsync}from"../../core/SaveChanges"

import{useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{paidTotal,checkoutBalance}from"../../../pms-shared/core/paymentStatus.mjs"
import useReservationsData from"./useReservationsData"
import useReservationTags from"./useReservationTags"
import ReservationRecord from"./ReservationRecord"
import ReservationEditPanel from"./ReservationEditPanel"
import ReservationActionBar from"./ReservationActionBar"
import ReservationCheckinDialog from"./ReservationCheckinDialog"
import ReservationNoShowDialog from"./ReservationNoShowDialog"
import ReservationCancellationDialog from"./ReservationCancellationDialog"
import CheckoutBalanceDialog from"./CheckoutBalanceDialog"
import ReservationList from"./ReservationList"
import{matchesReservationSearch}from"./reservationListPresentation.mjs"
import{matchesListFilters}from"./reservationTableModel.mjs"
import useReservationTablePreferences from"./useReservationTablePreferences"

const roomIds=item=>[...new Set([item.habitacion_id,...(item.habitaciones_ids||[])].filter(Boolean).map(Number))]
const dateKey=date=>{const value=date instanceof Date?date:new Date(date);return`${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,"0")}-${String(value.getDate()).padStart(2,"0")}`}
function paymentState(item,paid){const total=Number(item.precio_total)||0;if(total<=0)return"paid";if(paid<=0)return"due";if(paid>=total)return"paid";return"pending"}
const reservationStatusLabel=value=>value==="alojado"?"En hotel":value==="finalizada"?"Finalizada":value==="cancelada"?"Cancelada":value==="tentativa"?"Tentativa":value==="pendiente"?"Pendiente":"Confirmada"
const RECORD_SELECT="id,planning_pending_rooms,numero_reserva,nombre_huesped,email_huesped,telefono_huesped,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,fecha_entrada,fecha_salida,estado,no_show,no_show_at,no_show_release_date,no_show_penalty_amount,no_show_penalty_status,no_show_note,garantia_tipo,garantia_marca,garantia_ultimos4,canal_reserva,codigo_canal,precio_total,precio_sin_impuestos_nacionales,iva_porcentaje,iva_importe,impuestos_desglosados,condicion_iva_huesped,subtotal,descuento_tipo,descuento_valor,descuento_importe,tarifa_noche,noches,moneda,cantidad_huespedes,guest_profile_id,notas,created_at,tipo_estadia,servicios,mascotas_total,cochera_total,extra,extra_descripcion,early_checkin_importe,late_checkout_importe,regimen,hora_llegada_estimada,hora_salida_estimada,pais_huesped,nacionalidad_huesped,tipo_documento_huesped,dni_huesped,direccion_huesped,provincia_estado_huesped,cancellation_policy_id,cancellation_policy_snapshot,cancelled_at,cancellation_penalty_amount,cancellation_penalty_status,cancellation_note"

export default function ReservationsWorkspace({propertyId,onNavigate,allowedViews=[],focusReservationId,onFocusHandled,embedded=false,onCloseEmbedded,initialSection,initialAction}){
  const data=useReservationsData(propertyId,{completeHistory:!embedded})
  const tagging=useReservationTags(propertyId,!embedded)
  const[query,setQuery]=useState(""),[mode,setMode]=useState("all"),[filterOpen,setFilterOpen]=useState(false),[paymentFilter,setPaymentFilter]=useState("all"),[createdFilter,setCreatedFilter]=useState("all"),[sortMode,setSortMode]=useState("created-desc"),[selected,setSelected]=useState(null),[saving,setSaving]=useState(""),[editOpen,setEditOpen]=useState(false),[checkoutConfirm,setCheckoutConfirm]=useState(null),[checkinConfirm,setCheckinConfirm]=useState(null),[checkinError,setCheckinError]=useState(""),[checkinSection,setCheckinSection]=useState(null),[noShowConfirm,setNoShowConfirm]=useState(null),[noShowError,setNoShowError]=useState(""),[cancelConfirm,setCancelConfirm]=useState(null),[cancelError,setCancelError]=useState("")
  const {favorites,setFavorites,tableFilters,setTableFilters,tableColumns,setTableColumns,tableSort,setTableSort,tablePageSize,setTablePageSize}=useReservationTablePreferences(propertyId)
  const [tablePage,setTablePage]=useState(1)
  const focusReloadRef=useRef(null)
  const roomById=useMemo(()=>new Map(data.rooms.map(room=>[Number(room.id),room])),[data.rooms])
  const items=useMemo(()=>data.reservations.map(item=>{const paid=data.paymentByReservation.get(Number(item.id))||0,rooms=roomIds(item).map(id=>roomById.get(id)).filter(Boolean);return{...item,property_id:propertyId,paid,payment:paymentState(item,paid),room:rooms[0]||roomById.get(Number(item.habitacion_id)),rooms,tags:tagging.byReservation.get(String(item.id))||[]}}),[data.reservations,data.paymentByReservation,roomById,propertyId,tagging.byReservation])
  const modeCounts=useMemo(()=>({all:items.length,active:items.filter(item=>item.estado!=="cancelada"&&!item.no_show).length,noshow:items.filter(item=>item.no_show).length,trash:items.filter(item=>item.estado==="cancelada").length}),[items])
  const modeTitle=mode==="all"?"Todas las reservas":mode==="noshow"?"No Shows":mode==="trash"?"Reservas canceladas":"Reservas activas"

  function scrollTop(){if(embedded)return;if(typeof window!=="undefined")requestAnimationFrame(()=>window.scrollTo({top:0,left:0,behavior:"auto"}))}
  function syncRecordUrl(id){if(embedded)return;if(typeof window==="undefined")return;const url=new URL(window.location.href);if(viewOf(url)!=="reservations")return;setPropertyPath(url,propertyRoute(url.pathname)?.code,"reservations",id);window.history.replaceState({pmsView:"reservations",reservationId:id??null},"",url)}
  function enrichRecord(item){const paid=data.paymentByReservation.get(Number(item.id))||0,rooms=roomIds(item).map(id=>roomById.get(id)).filter(Boolean);return{...item,property_id:propertyId,paid,payment:paymentState(item,paid),room:rooms[0]||roomById.get(Number(item.habitacion_id)),rooms}}
  function openRecord(item){setCheckinSection(null);setEditOpen(false);setSelected(item);syncRecordUrl(item.id);scrollTop()}
  async function closeRecord(){if(!await confirmLeaveAsync("reservations",()=>{}))return;if(embedded){onCloseEmbedded?.();return}setEditOpen(false);setSelected(null);setCheckoutConfirm(null);setCheckinConfirm(null);setCheckinError("");setNoShowConfirm(null);setNoShowError("");setCancelConfirm(null);setCancelError("");syncRecordUrl(null)}

  useEffect(()=>{
    if(!focusReservationId){focusReloadRef.current=null;return}
    const wanted=Number(focusReservationId);let cancelled=false;syncRecordUrl(wanted);setEditOpen(false);if(selected&&Number(selected.id)!==wanted)setSelected(null)
    const target=items.find(item=>Number(item.id)===wanted)
    if(target){focusReloadRef.current=null;setMode(target.estado==="cancelada"?"trash":target.no_show?"noshow":"active");setSelected(target);scrollTop();onFocusHandled?.();return}
    if(focusReloadRef.current===String(wanted))return
    focusReloadRef.current=String(wanted)
    ;(async()=>{try{const{data:row,error:rowError}=await supabase.from("reservas").select(RECORD_SELECT).eq("property_id",propertyId).eq("id",wanted).single();if(rowError)throw rowError;if(cancelled)return;const record=enrichRecord(row);setMode(record.estado==="cancelada"?"trash":record.no_show?"noshow":"active");setSelected(record);scrollTop();onFocusHandled?.();data.load()}catch{if(cancelled)return;focusReloadRef.current=null;if(embedded){data.setError("No se pudo abrir esta reserva. Cerrá la ficha y volvé a intentar.");return}onFocusHandled?.();syncRecordUrl(null);data.setError("No se pudo abrir la reserva en este hotel.")}})()
    return()=>{cancelled=true;focusReloadRef.current=null}
  },[focusReservationId,items,onFocusHandled,propertyId,roomById,data.paymentByReservation])
  useEffect(()=>{if(embedded||focusReservationId||selected||typeof window==="undefined")return;const requested=Number(reservationOf(new URL(window.location.href)));if(!requested)return;const target=items.find(item=>Number(item.id)===requested);if(target){setMode(target.estado==="cancelada"?"trash":target.no_show?"noshow":"active");setSelected(target);scrollTop()}},[focusReservationId,items,selected])
  useEffect(()=>{if(!selected)return;const fresh=items.find(item=>Number(item.id)===Number(selected.id));if(fresh&&fresh!==selected)setSelected(fresh)},[items,selected])

  const initialActionHandled=useRef(false)
  useEffect(()=>{if(!embedded||!["checkin","editStay","editDetails"].includes(initialAction)||!selected||initialActionHandled.current)return;initialActionHandled.current=true;if(initialAction==="editStay")setEditOpen("stay");else if(initialAction==="editDetails")setEditOpen("details");else if(!selected.no_show&&!["cancelada","finalizada"].includes(selected.estado))requestCheckIn(selected)},[embedded,initialAction,selected])

  const visible=useMemo(()=>{const today=dateKey(new Date()),term=query.trim().toLowerCase();const filtered=items.filter(item=>{if(mode==="trash"&&item.estado!=="cancelada")return false;if(mode==="noshow"&&!item.no_show)return false;if(mode==="active"&&(item.estado==="cancelada"||item.no_show))return false;if(paymentFilter!=="all"&&item.payment!==paymentFilter)return false;if(createdFilter==="today"&&(!item.created_at||dateKey(item.created_at)!==today))return false;return matchesReservationSearch(item,term)&&matchesListFilters(item,tableFilters.enabled,tableFilters.values)});return[...filtered].sort((a,b)=>{if(sortMode==="created-asc")return new Date(a.created_at||0)-new Date(b.created_at||0);if(sortMode==="arrival-next"){const aFuture=String(a.fecha_entrada||"")>=today,bFuture=String(b.fecha_entrada||"")>=today;if(aFuture!==bFuture)return aFuture?-1:1;return aFuture?String(a.fecha_entrada||"").localeCompare(String(b.fecha_entrada||"")):String(b.fecha_entrada||"").localeCompare(String(a.fecha_entrada||""))}if(sortMode==="arrival-desc")return String(b.fecha_entrada||"").localeCompare(String(a.fecha_entrada||""));return new Date(b.created_at||0)-new Date(a.created_at||0)})},[items,mode,paymentFilter,createdFilter,query,sortMode,tableFilters])

  async function patch(item,changes,label){setSaving(String(item.id));data.setError("");try{const updated=await data.updateReservation(item.id,changes);if(selected?.id===item.id)setSelected(current=>({...current,...updated}));return true}catch(err){data.setError(err?.message||`No se pudo ${label}.`);return false}finally{setSaving("")}}
  function requestCheckIn(item){setCheckinSection(null);setCheckinError("");setCheckinConfirm(item)}
  async function confirmArrivalReservation(item){if(!item||saving||!needsArrivalConfirmation(item))return;setSaving(String(item.id));setCheckinError("");try{const updated=await data.confirmPendingReservation(item.id,item.estado);setCheckinConfirm(current=>current?.id===item.id?{...current,...updated}:current);setSelected(current=>current?.id===item.id?{...current,...updated}:current);notifyPms("Reserva confirmada. Revisá los controles antes de registrar el ingreso.",{title:"Reserva confirmada"})}catch(err){setCheckinError(err?.message||"No se pudo confirmar la reserva.")}finally{setSaving("")}}
  async function performCheckIn(item,confirmedDirty=false,selectedRooms=null){if(!item||saving)return;if(!arrivalStatusAllowsCheckin(item)){setCheckinError("Confirmá la reserva antes de registrar el ingreso.");return;}setSaving(String(item.id));data.setError("");setCheckinError("");try{const updated=await data.checkin(item.id,confirmedDirty,selectedRooms);if(selected?.id===item.id)setSelected(current=>({...current,...updated}));setCheckinConfirm(null);if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail:{title:"Check-in realizado",message:`${item.nombre_huesped} · ingreso registrado para las habitaciones seleccionadas.`}}))}catch(err){const message=err?.message||"No se pudo realizar el check-in.";setCheckinError(message);data.setError(message)}finally{setSaving("")}}
  async function checkout(item){
    if(!item||saving)return
    setSaving(String(item.id));data.setError("")
    try{
      const id=Number(item.id),[reservation,payments]=await Promise.all([
        supabase.from("reservas").select("id,precio_total,moneda,estado,no_show").eq("property_id",propertyId).eq("id",id).single(),
        supabase.from("pagos").select("id,monto,estado,refunded_amount").eq("property_id",propertyId).eq("reserva_id",id)
      ])
      if(reservation.error)throw reservation.error;if(payments.error)throw payments.error
      const fresh={...item,...reservation.data,paid:paidTotal(payments.data)}
      if(fresh.estado!=="alojado"||fresh.no_show)throw Error("La reserva ya no está alojada. Actualizá la ficha antes de continuar.")
      if(checkoutBalance(fresh).hasBalance){setCheckoutConfirm(fresh);return}
      const updated=await data.checkout(id)
      if(selected?.id===item.id)setSelected(current=>({...current,...updated}))
      setCheckoutConfirm(null)
      notifyPms(`${item.nombre_huesped} · estadía finalizada.`,{title:"Check-out realizado"})
    }catch(err){const message=err?.message||"No se pudo realizar el check-out.";data.setError(message);notifyPms(message,{tone:"error"})}
    finally{setSaving("")}
  }
  function payBeforeCheckout(item){setCheckoutConfirm(null);onNavigate?.("dailycash",{cashReservationId:Number(item.id),restoreScroll:false})}
  function resolveCheckin(item,target){
    if(!item||saving)return
    setCheckinConfirm(null);setCheckinError("")
    if(target==="stay"&&item.planning_pending_rooms?.length&&allowedViews.includes("planning")){onNavigate?.("planning");return}
    if(selected?.id!==item.id)openRecord(item)
    if(target==="stay"||target==="details"){setEditOpen(target);return}
    if(target==="folio")setCheckinSection({reservationId:item.id,section:"folio"})
  }
  function openHousekeepingFromCheckin(){setCheckinConfirm(null);setCheckinError("");onNavigate?.("housekeeping")}
  async function requestNoShow(item){if(item.no_show){if(!await confirmPms(`Reabrir la reserva ${item.numero_reserva||item.id} de ${item.nombre_huesped}? Volverá a bloquear disponibilidad si sus fechas se superponen con el Planning.`))return;setSaving(String(item.id));data.setError("");try{const updated=await data.restoreNoShow(item.id,"Reabierto manualmente desde Reservas");if(selected?.id===item.id)setSelected(current=>({...current,...updated}));setMode("active");if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail:{title:"No Show reabierto",message:`${item.nombre_huesped} volvió a reservas activas. Revisá disponibilidad antes de confirmar cambios.`}}))}catch(err){data.setError(err?.message||"No se pudo reabrir el No Show.")}finally{setSaving("")}return}setNoShowError("");setNoShowConfirm(item)}
  async function performNoShow(item,options){if(!item)return;setSaving(String(item.id));data.setError("");setNoShowError("");try{const updated=await data.markNoShow(item.id,options);if(selected?.id===item.id)setSelected(current=>({...current,...updated}));setNoShowConfirm(null);setMode("noshow");if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail:{title:"No Show registrado",message:`${item.nombre_huesped} · se quitó del Planning, se liberó la disponibilidad y quedó archivado en No Shows.`}}))}catch(err){const message=err?.message||"No se pudo registrar el No Show.";setNoShowError(message);data.setError(message)}finally{setSaving("")}}
  function payBeforeNoShow(item){setNoShowConfirm(null);setNoShowError("");onNavigate?.("dailycash",{cashReservationId:Number(item.id),restoreScroll:false})}
  function cancel(item){setCancelError("");setCancelConfirm(item)}
  async function performCancel(item,options){if(!item)return;setSaving(String(item.id));data.setError("");setCancelError("");try{await data.cancelReservation(item.id,options);setCancelConfirm(null);if(selected?.id===item.id)closeRecord();if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail:{title:"Reserva cancelada",message:`${item.nombre_huesped} · cancelación procesada según ${item.cancellation_policy_snapshot?.name||"la política asignada"}.`}}))}catch(err){const message=err?.message||"No se pudo cancelar la reserva.";setCancelError(message);data.setError(message)}finally{setSaving("")}}
  function payBeforeCancel(item){setCancelConfirm(null);setCancelError("");onNavigate?.("dailycash",{cashReservationId:Number(item.id),restoreScroll:false})}
  async function restore(item){await patch(item,{estado:"confirmada",no_show:false},"restaurar la reserva")}

  const checkoutDialog=<CheckoutBalanceDialog item={checkoutConfirm} saving={saving===String(checkoutConfirm?.id)} onClose={()=>setCheckoutConfirm(null)} onPay={()=>payBeforeCheckout(checkoutConfirm)}/>
  const checkinDialog=checkinConfirm?<ReservationCheckinDialog key={checkinConfirm.id} item={checkinConfirm} saving={saving===String(checkinConfirm?.id)} error={checkinError} onClose={()=>{setCheckinConfirm(null);setCheckinError("")}} onHousekeeping={allowedViews.includes("housekeeping")?openHousekeepingFromCheckin:undefined} onResolve={target=>resolveCheckin(checkinConfirm,target)} onConfirmReservation={()=>confirmArrivalReservation(checkinConfirm)} onConfirm={(confirmed,roomIds)=>performCheckIn(checkinConfirm,confirmed,roomIds)}/>:null
  const noShowDialog=<ReservationNoShowDialog item={noShowConfirm} saving={saving===String(noShowConfirm?.id)} error={noShowError} onClose={()=>{setNoShowConfirm(null);setNoShowError("")}} onPay={()=>payBeforeNoShow(noShowConfirm)} onConfirm={options=>performNoShow(noShowConfirm,options)}/>
  const cancellationDialog=<ReservationCancellationDialog item={cancelConfirm} saving={saving===String(cancelConfirm?.id)} error={cancelError} onClose={()=>{setCancelConfirm(null);setCancelError("")}} onPay={()=>payBeforeCancel(cancelConfirm)} onConfirm={options=>performCancel(cancelConfirm,options)}/>

  if(selected){
    const toolbarButton={height:34,padding:"0 11px",border:"1px solid var(--line)",borderRadius:9,background:"color-mix(in srgb,var(--panelSolid) 88%,transparent)",color:"var(--text)",font:"inherit",fontSize:10.5,fontWeight:850,cursor:"pointer",boxShadow:"inset 0 1px color-mix(in srgb,#fff 42%,transparent)"}
    const canShowCancel=selected.estado!=="cancelada"&&!selected.no_show&&selected.estado!=="finalizada"
    return <><ReservationRecord checkinSection={checkinSection} initialAction={embedded?initialAction:null} onPendingCheckin={()=>requestCheckIn(selected)} initialSection={initialSection} canShowCancel={canShowCancel} operationalActions={<ReservationActionBar item={selected} rooms={selected.rooms} propertyId={propertyId} onRefresh={data.load}/>} embedded={embedded} item={selected} room={selected.room} rooms={selected.rooms} payments={data.payments} propertyId={propertyId} allowedViews={allowedViews} onBack={closeRecord} onNavigate={onNavigate} saving={saving===String(selected.id)} onNoShow={()=>requestNoShow(selected)} onCancel={()=>cancel(selected)} onEdit={area=>setEditOpen(area==="details"?"details":"stay")} onPrimaryAction={()=>selected.estado==="alojado"?checkout(selected):requestCheckIn(selected)}/>{editOpen?<ReservationEditPanel initialArea={editOpen} item={selected} assignedRooms={selected.rooms} allRooms={data.rooms} saving={saving===String(selected.id)} onCancel={()=>setEditOpen(false)} onPreviewMove={data.previewMove} onMove={data.moveReservation} onUpdate={data.updateReservation} onSaved={()=>{setEditOpen(false);data.load()}}/>:null}{checkinDialog}{noShowDialog}{cancellationDialog}{checkoutDialog}</>
  }

  if(embedded)return <div role="status" style={{padding:24,color:"var(--muted)"}}>{data.error||"Cargando ficha de la reserva…"}</div>
  return <><ReservationList key={propertyId} tagging={tagging} favorites={favorites} setFavorites={setFavorites} canExport={allowedViews.includes("reports")||allowedViews.includes("receptionreports")} tableFilters={tableFilters} setTableFilters={setTableFilters} tableColumns={tableColumns} setTableColumns={setTableColumns} tableSort={tableSort} setTableSort={setTableSort} tablePage={tablePage} setTablePage={setTablePage} tablePageSize={tablePageSize} setTablePageSize={setTablePageSize} allItems={items} propertyId={propertyId} mode={mode} setMode={setMode} modeTitle={modeTitle} modeCounts={modeCounts} query={query} setQuery={setQuery} sortMode={sortMode} setSortMode={setSortMode} filterOpen={filterOpen} setFilterOpen={setFilterOpen} paymentFilter={paymentFilter} setPaymentFilter={setPaymentFilter} createdFilter={createdFilter} setCreatedFilter={setCreatedFilter} visible={visible} data={data} saving={saving} onOpen={openRecord} onCheckin={requestCheckIn} onCheckout={checkout} onNoShow={requestNoShow} onCancel={cancel} onRestore={restore}/>{checkinDialog}{noShowDialog}{cancellationDialog}{checkoutDialog}</>
}
