"use client"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{SaveChanges,usePendingChanges,useDraftChanges,confirmLeave,confirmDiscard}from"../../core/SaveChanges"
import{changed}from"../../core/editState.mjs"

import{useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import RoomingEditor from"../planning/RoomingEditor"
import PlanningRateChangeDialog from"../planning/PlanningRateChangeDialog"
import{readRoomMoveDecision}from"../rates/roomMoveQuote"
import{finalFromBookedNet,historicalVat,roomMoveDecision}from"../../core/operationalPrices.mjs"
import{applyRoomChoice,canChooseRoomRate,roomChoiceMatches,roomQuoteMatches,revertRoomChoice}from"./roomMoveDraft.mjs"
import ReservationAddRoomControl from"./ReservationAddRoomControl"
import ReservationRoomChangeControl from"./ReservationRoomChangeControl"
import ReservationGroupRoomChangeControl from"./ReservationGroupRoomChangeControl"
import ReservationMidStayRoomSplitControl from"./ReservationMidStayRoomSplitControl"
import ReservationMergeDialog from"./ReservationMergeDialog"
import{label,control}from"./reservationEditDialogStyles"
import ReservationEditWorkspace from"./ReservationEditWorkspace"
import{addDays,buildReservationMetadataPatch,buildEditedRoomDetails,capacity,diffDays,initialReservationEditDraft,money,originalNightlyRate,roundMoney,unique}from"./reservationEditUtils"

export default function ReservationEditPanel({item,assignedRooms=[],allRooms=[],saving=false,initialArea="stay",onCancel,onPreviewMove,onMove,onUpdate,onAddRoom,onMerge=async(primaryId,secondaryId)=>{const{data,error}=await supabase.rpc("hl_merge_reservations_atomic",{p_primary_id:Number(primaryId),p_secondary_id:Number(secondaryId)});if(error)throw error;return data},onSaved}){
  const[draft,setDraft]=useState(()=>initialReservationEditDraft(item,assignedRooms)),[error,setError]=useState(""),[availabilityError,setAvailabilityError]=useState(""),[availabilityOk,setAvailabilityOk]=useState(""),[checkingAvailability,setCheckingAvailability]=useState(false),[pending,setPending]=useState(null),[working,setWorking]=useState(false),[stayFees,setStayFees]=useState({early_checkin_percent:35,late_checkout_percent:35,early_checkin_time:"08:00",late_checkout_time:"18:00"}),[mergeOpen,setMergeOpen]=useState(false)
  const[focused,setFocused]=useState(null),[area,setArea]=useState(initialArea==="details"?"details":"stay"),[review,setReview]=useState(false)
  const guard=useDraftChanges("reservations",draft,initialReservationEditDraft(item,assignedRooms));const close=()=>guard.close(onCancel);
  const validationSeq=useRef(0),saveLock=useRef(false)
  const ids=unique(draft.roomIds?.length?draft.roomIds:[draft.roomId]),isGroup=ids.length>1,currentIds=unique([item.habitacion_id,...(item.habitaciones_ids||[])])
  const selectedRooms=ids.map(id=>allRooms.find(room=>String(room.id)===id)||assignedRooms.find(room=>String(room.id)===id)).filter(Boolean)
  const focusId=selectedRooms.some(room=>String(room.id)===focused)?focused:String(selectedRooms[0]?.id||"")
  const currentRoom=allRooms.find(room=>Number(room.id)===Number(item.habitacion_id))||assignedRooms[0],targetRoom=selectedRooms[0]
  const commercialCategories=useMemo(()=>[...new Set(allRooms.map(room=>String(room.tipo||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"es")),[allRooms])
  const oldNights=Math.max(1,Number(item.noches)||diffDays(item.fecha_entrada,item.fecha_salida)),newNights=diffDays(draft.start,draft.end),roomChanged=!isGroup&&String(item.habitacion_id)!==String(draft.roomId),datesChanged=item.fecha_entrada!==draft.start||item.fecha_salida!==draft.end,durationChanged=oldNights!==newNights
  const assignedGuests=ids.reduce((sum,id)=>sum+Math.max(0,Number(draft.roomAssignments?.[id]?.guests)||0),0)
  const totalCapacity=selectedRooms.reduce((sum,room)=>sum+capacity(room),0)
  const nightlyStayRate=ids.reduce((sum,id)=>sum+Number(draft.roomAssignments?.[id]?.rate??0),0)
  const originalNightlyStayRate=originalNightlyRate(item,currentIds),existingDetails=Array.isArray(item.habitaciones_detalle)?item.habitaciones_detalle:[]
  const groupStayTotal=isGroup?ids.reduce((sum,id)=>{const detail=existingDetails.find(value=>String(value?.habitacion_id)===id)||{},start=detail.fecha_entrada||item.fecha_entrada,end=detail.fecha_salida||item.fecha_salida,rate=Number(draft.roomAssignments?.[id]?.rate??detail.tarifa_noche)||0;return sum+rate*diffDays(start,end)},0):nightlyStayRate*newNights
  const previousStayTotal=isGroup?groupStayTotal:originalNightlyStayRate*oldNights,newStayTotal=groupStayTotal,stayDelta=newStayTotal-previousStayTotal
  const earlyPercent=Math.max(0,Math.min(100,Number(stayFees.early_checkin_percent)||35)),latePercent=Math.max(0,Math.min(100,Number(stayFees.late_checkout_percent)||35)),earlyTime=stayFees.early_checkin_time||"08:00",lateTime=stayFees.late_checkout_time||"18:00"
  const earlyAmount=draft.earlyCheckin?(draft.originalEarlyAmount>0?draft.originalEarlyAmount:roundMoney(nightlyStayRate*earlyPercent/100)):0
  const lateAmount=draft.lateCheckout?(draft.originalLateAmount>0?draft.originalLateAmount:roundMoney(nightlyStayRate*latePercent/100)):0
  const displayVatRate=historicalVat(item),displayRate=value=>finalFromBookedNet(value,item)
  const busy=working||saving||checkingAvailability
  const serviceLocked=item.estado==="finalizada"||item.estado==="cancelada"||item.no_show
  const originalEarly=Boolean(item.early_checkin)||Number(item.early_checkin_importe)>0,originalLate=Boolean(item.late_checkout)||Number(item.late_checkout_importe)>0

  useEffect(()=>{
    let cancelled=false
    async function loadFees(){const propertyId=item.property_id;if(!propertyId)return;const{data}=await supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle();if(cancelled)return;const prefs=data?.settings?.preferences||{};setStayFees({early_checkin_percent:prefs.early_checkin_percent??35,late_checkout_percent:prefs.late_checkout_percent??35,early_checkin_time:prefs.early_checkin_time||"08:00",late_checkout_time:prefs.late_checkout_time||"18:00"})}
    loadFees().catch(()=>{});return()=>{cancelled=true}
  },[item.property_id])

  async function validateCandidate({start,end,roomId,apply}){
    if(!start||!end||end<=start){setAvailabilityOk("");setAvailabilityError("La salida debe ser posterior a la entrada.");return false}
    if(isGroup&&(start!==draft.start||end!==draft.end)){setAvailabilityOk("");setAvailabilityError("Las fechas de una reserva grupal se editan por habitación para validar todo el conjunto.");return false}
    const seq=++validationSeq.current;setCheckingAvailability(true);setAvailabilityError("");setAvailabilityOk("")
    try{const preview=await onPreviewMove({reservationId:item.id,roomId:Number(roomId),start,end});if(seq!==validationSeq.current)return false;if(!preview?.ok){setAvailabilityError(preview?.message||"La habitación no está disponible para ese cambio.");return false}apply?.();const target=allRooms.find(room=>Number(room.id)===Number(roomId))||currentRoom;setAvailabilityOk(`Disponible · Hab. ${target?.nombre||"—"} · ${diffDays(start,end)} noche${diffDays(start,end)===1?"":"s"}.`);return true}catch(err){if(seq===validationSeq.current)setAvailabilityError(err?.message||"No se pudo comprobar la disponibilidad.");return false}finally{if(seq===validationSeq.current)setCheckingAvailability(false)}
  }
  async function specialAvailability(nextEarly,nextLate){const start=nextEarly?addDays(draft.start,-1):draft.start,end=nextLate?addDays(draft.end,1):draft.end;for(const id of ids){const preview=await onPreviewMove({reservationId:item.id,roomId:Number(id),start,end});if(!preview?.ok)return{ok:false,message:String(preview?.message||"La habitación no está disponible.").replace(/^No se puede aplicar el cambio:\s*/,"")}}return{ok:true}}
  async function toggleSpecial(kind){const key=kind==="early"?"earlyCheckin":"lateCheckout",label=kind==="early"?"Early check-in":"Late check-out",next=!draft[key];if(!next){setDraft(current=>({...current,[key]:false}));setAvailabilityError("");setAvailabilityOk("");return}const seq=++validationSeq.current;setCheckingAvailability(true);setAvailabilityError("");setAvailabilityOk("");try{const result=await specialAvailability(kind==="early"?true:draft.earlyCheckin,kind==="late"?true:draft.lateCheckout);if(seq!==validationSeq.current)return;if(!result.ok){setAvailabilityError(`No se puede habilitar ${label}: ${result.message}`);return}setDraft(current=>({...current,[key]:true}));setAvailabilityOk(`${label} disponible · se protege el turno de la habitación en el Planning.`)}catch(err){if(seq===validationSeq.current)setAvailabilityError(`No se puede habilitar ${label}: ${err?.message||"no se pudo comprobar la disponibilidad."}`)}finally{if(seq===validationSeq.current)setCheckingAvailability(false)}}

  async function changeStart(nextStart){if(!nextStart)return;const nights=Math.max(1,diffDays(draft.start,draft.end)),nextEnd=addDays(nextStart,nights);await validateCandidate({start:nextStart,end:nextEnd,roomId:draft.roomId,apply:()=>setDraft(current=>({...current,start:nextStart,end:nextEnd}))})}
  async function changeEnd(nextEnd){if(!nextEnd)return;await validateCandidate({start:draft.start,end:nextEnd,roomId:draft.roomId,apply:()=>setDraft(current=>({...current,end:nextEnd}))})}
  async function changeNights(value){const count=Math.max(1,Number(value)||1),nextEnd=addDays(draft.start,count);await validateCandidate({start:draft.start,end:nextEnd,roomId:draft.roomId,apply:()=>setDraft(current=>({...current,end:nextEnd}))})}
  async function changeRoom(nextId,option){
    if(busy||saveLock.current||isGroup)return false
    const nextRoom=allRooms.find(room=>String(room.id)===String(nextId));if(!nextRoom)return false
    if(String(nextId)===String(item.habitacion_id))return validateCandidate({start:draft.start,end:draft.end,roomId:nextId,apply:()=>setDraft(current=>revertRoomChoice(current,item,currentRoom))})
    setError("");setAvailabilityOk("");setAvailabilityError("")
    // The selector already loaded the calendar. Ask immediately on the destination click.
    setPending(roomMoveDecision({reservation:item,sourceRoom:currentRoom,targetRoom:nextRoom,start:draft.start,end:draft.end,targetRate:option?.rate,rateIssue:option?.rateIssue}))
    return true
  }
  async function acceptRoomChoice(reprice){
    if(busy||saveLock.current||!pending||!canChooseRoomRate(pending,reprice))return
    const choice=pending
    const ok=await validateCandidate({start:choice.start,end:choice.end,roomId:choice.roomId,apply:()=>setDraft(current=>applyRoomChoice(current,choice,reprice))})
    if(ok)setPending(null)
    else {setPending(null);setError("No se pudo seleccionar esa habitación. Revisá la disponibilidad.")}
  }
  function changeGuests(value){const guests=Math.max(1,Number(value)||1);setDraft(current=>({...current,guests}))}
  const detailsFor=(rateOverride=null,baseItem=item)=>buildEditedRoomDetails({selectedRooms,draft,rateOverride,baseItem,item,roomChanged,assignedRooms,currentRoom})
  async function saveMetadata(baseItem=item,rateOverride=null){const details=detailsFor(rateOverride,baseItem),effectiveNightly=rateOverride!=null&&details.length===1?Number(rateOverride):details.reduce((sum,detail)=>sum+Math.max(0,Number(detail.tarifa_noche)||0),0)||Number(rateOverride)||Number(baseItem.tarifa_noche)||nightlyStayRate;const patch=buildReservationMetadataPatch({baseItem,draft,details,ids,effectiveNightly,addedStayAmount:0,earlyPercent,latePercent,newNights});const updated=await onUpdate(baseItem.id,patch);guard.reset(draft);notifyPms("Cambios de la reserva guardados.");onSaved?.({...baseItem,...updated});return updated}
  async function preflight(){if(draft.end<=draft.start)throw new Error("La salida debe ser posterior a la entrada.");if(!selectedRooms.length)throw new Error("Elegí una habitación activa.");if(Number(draft.guests)>totalCapacity)throw new Error(`La capacidad seleccionada es de ${totalCapacity} huésped${totalCapacity===1?"":"es"}.`);if(assignedGuests!==Number(draft.guests))throw new Error(`Distribuí los ${draft.guests} huésped${Number(draft.guests)===1?"":"es"} en el Rooming antes de guardar.`);if(currentIds.length>1&&datesChanged)throw new Error("Las fechas de una reserva grupal se editan por habitación para validar todo el conjunto.");if(datesChanged||roomChanged){const preview=await onPreviewMove({reservationId:item.id,roomId:Number(draft.roomId),start:draft.start,end:draft.end});if(!preview?.ok)throw new Error(preview?.message||"La habitación no está disponible para ese cambio.")}if(draft.earlyCheckin!==originalEarly||draft.lateCheckout!==originalLate){const special=await specialAvailability(draft.earlyCheckin,draft.lateCheckout);if(!special.ok)throw new Error(`No se pueden guardar los horarios especiales: ${special.message}`)}}
  async function persistMove(reprice){
    const moved=await onMove({reservationId:item.id,roomId:Number(draft.roomId),start:draft.start,end:draft.end,reprice:Boolean(reprice)})
    try{await saveMetadata(moved,Number(moved.tarifa_noche??item.tarifa_noche??0));setPending(null)}
    catch{guard.reset(draft);setPending(null);notifyPms("El movimiento se guardó, pero no se pudieron guardar los demás cambios. Volvé a abrir la ficha.",{tone:"error"});onSaved?.(moved)}
  }
  function saveError(err){setReview(false);const message=err?.message||"No se pudo guardar la reserva.";setError(message);notifyPms(message,{tone:"error"})}
  async function commitDuration(){
    if(busy||saveLock.current||pending?.kind!=="duration")return
    saveLock.current=true;setWorking(true);setError("")
    try{await preflight();await persistMove(false)}
    catch(err){setPending(null);saveError(err)}
    finally{saveLock.current=false;setWorking(false)}
  }
  async function requestSave(){
    if(busy||serviceLocked||saveLock.current||!guard.dirty)return
    saveLock.current=true;setWorking(true);setError("")
    try{
      await preflight()
      if(roomChanged){
        const choice=draft.roomMoveChoice,context={reservationId:item.id,roomId:draft.roomId,start:draft.start,end:draft.end}
        // Only ask again if the accepted destination, dates or updated calendar price changed.
        if(!roomChoiceMatches(choice,context)||choice.reprice){
          const fresh=await readRoomMoveDecision({reservation:item,sourceRoom:currentRoom,targetRoom,start:draft.start,end:draft.end})
          if(!roomChoiceMatches(choice,context)||!roomQuoteMatches(choice,fresh)){setPending(fresh);return}
        }
        await persistMove(choice.reprice);return
      }
      if(durationChanged){setPending({kind:"duration",reservationId:item.id,roomId:Number(draft.roomId),start:draft.start,end:draft.end,oldStart:item.fecha_entrada,oldEnd:item.fecha_salida,oldNights,newNights,sourceRoom:currentRoom,targetRoom:targetRoom||currentRoom,currentRate:Number(item.tarifa_noche)||0,targetRate:Number(item.tarifa_noche)||0,netRates:true,vatRate:displayVatRate,currency:item.moneda||"ARS"});return}
      if(datesChanged)await persistMove(false);else await saveMetadata(item)
    }catch(err){saveError(err)}
    finally{saveLock.current=false;setWorking(false)}
  }


  const availabilityStyle=availabilityError?{border:"1px solid color-mix(in srgb,var(--red) 30%,var(--line))",background:"color-mix(in srgb,var(--red) 7%,var(--panelSolid))",color:"var(--red)"}:checkingAvailability?{border:"1px solid color-mix(in srgb,#c68b24 28%,var(--line))",background:"color-mix(in srgb,#e4a52f 8%,var(--panelSolid))",color:"#956718"}:{border:"1px solid color-mix(in srgb,#2f9b61 26%,var(--line))",background:"color-mix(in srgb,#37a96a 7%,var(--panelSolid))",color:"#26794d"},serviceButton=active=>({display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,padding:"12px 13px",border:`1px solid ${active?"color-mix(in srgb,var(--accent) 38%,var(--line))":"var(--line)"}`,borderRadius:12,background:active?"color-mix(in srgb,var(--accent) 7%,var(--panelSolid))":"var(--panelSolid)",color:"var(--text)",font:"inherit",textAlign:"left",cursor:serviceLocked||busy?"not-allowed":"pointer",opacity:serviceLocked?0.58:1})
  return <><ReservationEditWorkspace item={item} ids={ids} selectedRooms={selectedRooms} existingDetails={existingDetails} draft={draft} isGroup={isGroup} focusId={focusId} busy={busy} review={review} area={area} setFocused={setFocused} setArea={setArea} setReview={setReview} displayRate={displayRate} newStayTotal={newStayTotal} earlyAmount={earlyAmount} lateAmount={lateAmount} dirty={guard.dirty} serviceLocked={serviceLocked} close={close} requestSave={requestSave}>

        {error?<div role="alert" style={{marginTop:12,padding:"10px 12px",border:"1px solid color-mix(in srgb,var(--red) 30%,var(--line))",borderRadius:10,background:"color-mix(in srgb,var(--red) 7%,var(--panelSolid))",color:"var(--red)",fontSize:11,fontWeight:800}}>{error}</div>:null}
        <div hidden={review||area!=="stay"}>
          <h3>Estadía y disponibilidad</h3><p className="hl-edit-note">Modificá las fechas y buscá las habitaciones disponibles.</p>
          {currentIds.length>1?<p className="hl-edit-note">Reserva con varias habitaciones o tramos: se conservan las fechas de cada tramo; no se cambian en bloque.</p>:null}
          <div className="hl-edit-fields"><label style={label}>Llegada<input style={control} disabled={busy||serviceLocked||currentIds.length>1} type="date" value={draft.start} onChange={event=>changeStart(event.target.value)}/></label><label style={label}>Salida<input style={control} disabled={busy||serviceLocked||currentIds.length>1} type="date" min={addDays(draft.start,1)} value={draft.end} onChange={event=>changeEnd(event.target.value)}/></label><label style={label}>Noches<input style={control} disabled={busy||serviceLocked||currentIds.length>1} type="number" min="1" value={newNights} onChange={event=>changeNights(event.target.value)}/></label><label style={label}>Huéspedes<input style={control} disabled={busy||serviceLocked} type="number" min="1" max={Math.max(1,totalCapacity)} value={draft.guests} onChange={event=>changeGuests(event.target.value)}/></label></div>
          {(checkingAvailability||availabilityError||availabilityOk)?<div style={{...availabilityStyle,marginTop:10,padding:"8px 9px 8px 11px",borderRadius:10,fontSize:10.5,fontWeight:800,display:"flex",alignItems:"center",justifyContent:"space-between",gap:10}}><span>{checkingAvailability?"Comprobando disponibilidad en el Planning…":availabilityError||`✓ ${availabilityOk}`}</span>{!checkingAvailability?<button type="button" aria-label="Cerrar aviso de disponibilidad" onClick={()=>{setAvailabilityError("");setAvailabilityOk("")}} style={{width:26,height:26,flex:"0 0 26px",display:"grid",placeItems:"center",border:"1px solid color-mix(in srgb,currentColor 20%,transparent)",borderRadius:8,background:"color-mix(in srgb,var(--panelSolid) 62%,transparent)",color:"inherit",font:"inherit",fontSize:14,fontWeight:900,cursor:"pointer"}}>×</button>:null}</div>:null}
          {!isGroup?<ReservationRoomChangeControl item={item} roomId={draft.roomId} start={draft.start} end={draft.end} currentRoom={currentRoom} selectedRoom={targetRoom} allRooms={allRooms} busy={busy||serviceLocked} isGroup={false} choice={draft.roomMoveChoice} onSelect={changeRoom} inline lockDisabled={guard.dirty}/>:null}
          {isGroup?<ReservationGroupRoomChangeControl item={item} allRooms={allRooms} busy={busy||guard.dirty||serviceLocked} focusedRoomId={focusId} onMoved={updated=>onSaved?.(updated)}/>:null}
          <h3 className="hl-edit-subhead">Ocupación, categoría y camas</h3>
          <fieldset disabled={busy||serviceLocked} style={{border:0,padding:0,margin:0,minWidth:0}}><RoomingEditor draft={draft} setDraft={setDraft} rooms={selectedRooms} categories={commercialCategories} currency={item.moneda||"ARS"} editableRate={false} focusedRoomId={focusId}/></fieldset>
          {isGroup&&guard.dirty?<p className="hl-edit-note">Guardá los cambios de ocupación antes de reasignar una habitación del grupo.</p>:null}{isGroup?<p className="hl-edit-note">Distribución total: {assignedGuests}/{draft.guests} huéspedes. Seleccioná otra habitación a la izquierda para editarla.</p>:null}
        </div>
        <div hidden={review||area!=="details"}>
          <h3>Datos y condiciones</h3><p className="hl-edit-note">Titular: {item.nombre_huesped}. La ficha completa de pasajeros se gestiona desde la reserva.</p>
          <div className="hl-edit-fields"><label style={label}>Teléfono<input style={control} disabled={busy||serviceLocked} value={draft.phone} onChange={event=>setDraft(current=>({...current,phone:event.target.value}))} placeholder="11 0000-0000"/></label><label style={label}>Régimen<select style={control} disabled={busy||serviceLocked} value={draft.regimen} onChange={event=>setDraft(current=>({...current,regimen:event.target.value}))}><option>Alojamiento</option><option>Solo alojamiento</option><option>Desayuno incluido</option><option>Media pensión</option><option>Pensión completa</option><option>Todo incluido</option></select></label></div>
          <div style={{marginTop:12,padding:"12px",border:"1px solid var(--line)",borderRadius:13,background:"color-mix(in srgb,var(--bg) 34%,var(--panelSolid))"}}><div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",gap:10,marginBottom:9}}><div><b style={{fontSize:12}}>Horarios especiales</b></div><small style={{fontSize:9.5,color:"var(--muted)"}}>Configuración del hotel</small></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:8}}><button type="button" disabled={serviceLocked||busy} onClick={()=>toggleSpecial("early")} style={serviceButton(draft.earlyCheckin)}><span><b style={{display:"block",fontSize:11.5}}>{draft.earlyCheckin?"✓ ":""}Early check-in</b><small style={{display:"block",marginTop:3,color:"var(--muted)"}}>{earlyPercent}% de la tarifa · desde {earlyTime}</small></span><strong style={{fontSize:12,color:draft.earlyCheckin?"var(--accent)":"var(--muted)"}}>{draft.earlyCheckin?`+ ${money(displayRate(earlyAmount),item.moneda)}`:"Agregar"}</strong></button><button type="button" disabled={serviceLocked||busy} onClick={()=>toggleSpecial("late")} style={serviceButton(draft.lateCheckout)}><span><b style={{display:"block",fontSize:11.5}}>{draft.lateCheckout?"✓ ":""}Late check-out</b><small style={{display:"block",marginTop:3,color:"var(--muted)"}}>{latePercent}% de la tarifa · hasta {lateTime}</small></span><strong style={{fontSize:12,color:draft.lateCheckout?"var(--accent)":"var(--muted)"}}>{draft.lateCheckout?`+ ${money(displayRate(lateAmount),item.moneda)}`:"Agregar"}</strong></button></div></div>
        </div>
        <div hidden={review||area!=="operations"}>
          <h3>Gestionar habitaciones</h3><p className="hl-edit-note">Estas operaciones se confirman por separado y actualizan la reserva al finalizar.</p>
          {guard.dirty?<p role="status" className="hl-edit-warning">Primero guardá o descartá las modificaciones pendientes para realizar otra operación.</p>:null}
          <ReservationAddRoomControl item={item} allRooms={allRooms} busy={busy||guard.dirty} serviceLocked={serviceLocked} onPreviewMove={onPreviewMove} onAddRoom={onAddRoom} onAdded={updated=>onSaved?.(updated)}/>
          {!guard.dirty&&!busy?<ReservationMidStayRoomSplitControl item={item} rooms={allRooms} propertyId={item.property_id}/>:null}
          {!serviceLocked&&onMerge?<div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,marginTop:10,padding:"11px 12px",border:"1px solid color-mix(in srgb,var(--accent) 18%,var(--line))",borderRadius:12,background:"color-mix(in srgb,var(--accent) 4%,var(--panelSolid))"}}><div><b style={{display:"block",fontSize:11.5}}>Fusionar reservas</b><small style={{display:"block",marginTop:3,fontSize:10,color:"var(--muted)"}}>Uní otra reserva existente a esta ficha y consolidá habitaciones, pasajeros, pagos y folio.</small></div><button type="button" disabled={busy||guard.dirty} onClick={()=>setMergeOpen(true)} style={{height:38,padding:"0 13px",border:"1px solid color-mix(in srgb,var(--accent) 28%,var(--line))",borderRadius:10,background:"color-mix(in srgb,var(--accent) 8%,var(--panelSolid))",color:"var(--accent)",font:"inherit",fontSize:10.5,fontWeight:900,cursor:"pointer"}}>⇄ Fusionar reservas</button></div>:null}
        </div>
        </ReservationEditWorkspace>{mergeOpen?<ReservationMergeDialog item={item} propertyId={item.property_id} rooms={allRooms} onMerge={onMerge} onClose={()=>setMergeOpen(false)} onMerged={updated=>{setMergeOpen(false);onSaved?.(updated)}}/>:null}<PlanningRateChangeDialog change={pending} saving={busy} onKeep={()=>pending?.kind==="duration"?commitDuration():acceptRoomChoice(false)} onReprice={()=>acceptRoomChoice(true)} onCancel={()=>!busy&&setPending(null)}/></>
}
