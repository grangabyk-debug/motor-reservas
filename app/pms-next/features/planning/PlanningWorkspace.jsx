"use client"
import{guestSelectionDraft}from"./guestSelectionModel.mjs"
import{guestDetailsPayload,guestComposition}from"./reservationGuestModel.mjs"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{usePendingChanges,confirmDiscardAsync}from"../../core/SaveChanges"

import{useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{reservationOrigins,validManualOrigin}from"../../core/reservationOrigins.mjs"
import usePlanningData from"./usePlanningData"
import usePlanningPreferences from"./usePlanningPreferences"
import{planningDisplayPreferences,planningWindowLead}from"./planningPreferencesModel.mjs"
import PlanningToolbar from"./PlanningToolbar"
import usePlanningGroupInventory from"./usePlanningGroupInventory"
import PlanningGroupsPanel from"./PlanningGroupsPanel"
import PlanningCalendar from"./PlanningCalendar"
import{normalizeZoom}from"./planningZoom.mjs"
import usePlanningMovement from"./usePlanningMovement"
import{planningSearchProjection}from"./planningSearchModel.mjs"
import ReservationPreview from"./ReservationPreview"
import PlanningRateChangeDialog from"./PlanningRateChangeDialog"
import{CreateReservationDrawer,ReservationDetailDrawer}from"./PlanningDrawers"
import PlanningReservationSheet from"./PlanningReservationSheet"
import{planningStage}from"./planningLifecycle"
import{sortRoomsForView,groupRoomsForView}from"../../core/roomOrder"
import{expandedPlanningRooms,planningRoomsBetween}from"./planningInventoryModel.mjs"
import useRoomViewOrder from"../../core/useRoomViewOrder"
import PmsIcon from"../../components/shell/PmsIcons"
import s from"./planning.module.css"

const DAY=86400000
const pad=value=>String(value).padStart(2,"0")
const keyFromDate=date=>`${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`
const fromKey=value=>{const[y,m,d]=String(value).split("-").map(Number);return new Date(y,m-1,d,12)}
const addDays=(value,amount)=>keyFromDate(new Date(fromKey(value).getTime()+amount*DAY))
const diffDays=(a,b)=>Math.round((fromKey(b)-fromKey(a))/DAY)
const shortDate=value=>new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short"}).format(fromKey(value)).replace(".","")
const roomHas=(item,roomId)=>Number(item.habitacion_id)===Number(roomId)||(item.habitaciones_ids||[]).map(Number).includes(Number(roomId))
const overlaps=(item,start,end)=>item.fecha_entrada<end&&item.fecha_salida>start
const uniqueIds=values=>[...new Set((values||[]).filter(Boolean).map(value=>String(value)))]

export default function PlanningWorkspace({propertyId,property,onNavigate,newReservationRequest=0,newReservationGuest=null,active=true,allowedViews=[]}){
  const today=keyFromDate(new Date())
  const [zoomTest]=useState(()=>typeof window!=="undefined" && window.location.hostname==="motor-reservas-app-git-staging-gag7.vercel.app" && new URL(performance.getEntriesByType("navigation")[0]?.name||window.location.href).searchParams.get("planningTest")==="zoom")
  const[anchor,setAnchor]=useState(today),[query,setQuery]=useState(""),[roomQuery,setRoomQuery]=useState(""),[typeFilter,setTypeFilter]=useState("all"),[channelFilter,setChannelFilter]=useState("all"),[statusFilter,setStatusFilter]=useState("all")
  const[selected,setSelected]=useState(null),[preview,setPreview]=useState(null),[dragging,setDragging]=useState(null),[dropCell,setDropCell]=useState(""),[saving,setSaving]=useState(false),[rateMove,setRateMove]=useState(null)
  const[formOpen,setFormOpen]=useState(false),[drawerStep,setDrawerStep]=useState(0),[draft,setDraft]=useState(null),[draftState,setDraftState]=useState(""),[,setHasSavedDraft]=useState(false),[formError,setFormError]=useState("")
  const[quickBlockRequest,setQuickBlockRequest]=useState(null),[groupsOpen,setGroupsOpen]=useState(false),[splitSuggestion,setSplitSuggestion]=useState(null)
  const[preferences,setSettings]=usePlanningPreferences(propertyId,zoomTest),settings=useMemo(()=>planningDisplayPreferences(preferences),[preferences])
  const[settingsOpen,setSettingsOpen]=useState(false),[selecting,setSelecting]=useState(false),[rangeSelection,setRangeSelection]=useState(null)
  const lastNewReservationRequest=useRef(0),formErrorTimer=useRef(null),draftTimer=useRef(null),saveLock=useRef(false)

  const days=useMemo(()=>Array.from({length:settings.rangeDays},(_,index)=>addDays(anchor,index-planningWindowLead(settings.rangeDays))),[anchor,settings.rangeDays]),windowStart=days[0],windowEndExclusive=addDays(days.at(-1),1)
  const data=usePlanningData(propertyId,windowStart,windowEndExclusive),dayWidth=normalizeZoom(settings.zoom)
  const groups=usePlanningGroupInventory(allowedViews.includes("groups")?propertyId:null,days,today)
  const roomById=useMemo(()=>new Map(data.rooms.map(room=>[Number(room.id),room])),[data.rooms])
  const defaultRoomId=useMemo(()=>[...data.rooms].filter(room=>room.activa!==false&&room.estado!=="mantenimiento").sort((a,b)=>(Number(a.precio)||0)-(Number(b.precio)||0)||String(a.nombre||"").localeCompare(String(b.nombre||""),"es",{numeric:true}))[0]?.id||data.rooms[0]?.id||null,[data.rooms])
  const defaultPolicyId=useMemo(()=>data.cancellationPolicies?.find(policy=>policy.is_default)?.id||"",[data.cancellationPolicies])
  const clearReservationPending=usePendingChanges("planning",Boolean(formOpen&&draft),discardDraft);
  const draftKey=propertyId?`hl:pms-next:reservation-draft:${propertyId}`:"",quoteSeedKey=propertyId?`hl:pms-next:quote-reservation-seed:${propertyId}`:""
  const roomTypes=useMemo(()=>[...new Set(data.rooms.map(room=>room.tipo||"Sin tipo"))].sort(),[data.rooms]),channels=useMemo(()=>[...new Set(data.reservations.filter(item=>!item.no_show).map(item=>item.canal_reserva||"Walk-in"))].sort(),[data.reservations])
  const availabilityReservations=useMemo(()=>data.reservations.filter(item=>!item.no_show),[data.reservations])
  const [roomOrder,setRoomOrder]=useRoomViewOrder(propertyId)
  const[collapsedGroups,setCollapsedGroups]=useState({})
  useEffect(()=>{setCollapsedGroups({})},[propertyId,roomOrder])
  const visibleRooms=useMemo(()=>{const term=roomQuery.trim().toLowerCase();return sortRoomsForView(data.rooms.filter(room=>(typeFilter==="all"||(room.tipo||"Sin tipo")===typeFilter)&&(!term||`${room.nombre} ${room.tipo||""} ${room.floor_name||""}`.toLowerCase().includes(term))),roomOrder)},[data.rooms,typeFilter,roomQuery,roomOrder])
  const roomGroups=useMemo(()=>groupRoomsForView(visibleRooms,roomOrder),[visibleRooms,roomOrder])
  const searchActive=Boolean(query.trim()||roomQuery.trim())
  const selectableRooms=useMemo(()=>expandedPlanningRooms(roomGroups,collapsedGroups,searchActive),[roomGroups,collapsedGroups,searchActive])
  const selectableKey=JSON.stringify(selectableRooms.map(room=>String(room.id)))
  useEffect(()=>{setSelecting(false);setRangeSelection(null)},[selectableKey,anchor,settings.rangeDays])
  function toggleRoomGroup(key){if(searchActive||dragging||selecting||rangeSelection||saving||selected||formOpen||rateMove)return;setPreview(null);setCollapsedGroups(current=>({...current,[key]:!current[key]}))}
  const visibleReservations=useMemo(()=>planningSearchProjection(data.reservations.filter(item=>!item.no_show),roomById,query).map(item=>statusFilter==="all"&&channelFilter==="all"?item:{...item,_planningSearchMatch:item._planningSearchMatch!==false&&(statusFilter==="all"||planningStage(item,today)===statusFilter)&&(channelFilter==="all"||(item.canal_reserva||"Walk-in")===channelFilter)}),[data.reservations,statusFilter,channelFilter,query,roomById,today])
  const searchMatches=useMemo(()=>new Set(visibleReservations.filter(item=>item._planningSearchMatch===true&&visibleRooms.some(room=>roomHas(item,room.id))&&item.fecha_entrada<windowEndExclusive&&item.fecha_salida>=windowStart).map(item=>String(item.id))).size,[visibleReservations,visibleRooms,windowStart,windowEndExclusive])

  useEffect(()=>{if(draftKey)try{setHasSavedDraft(Boolean(localStorage.getItem(draftKey)))}catch{}},[draftKey])
  useEffect(()=>{if(!draftKey||!draft)return;draftTimer.current=setTimeout(()=>{try{localStorage.setItem(draftKey,JSON.stringify({...draft,savedAt:new Date().toISOString()}));setHasSavedDraft(true);setDraftState("Borrador guardado automáticamente")}catch{setDraftState("No se pudo guardar el borrador")}},220);return()=>{clearTimeout(draftTimer.current);draftTimer.current=null}},[draft,draftKey])
  useEffect(()=>()=>{if(formErrorTimer.current)clearTimeout(formErrorTimer.current)},[])
  useEffect(()=>{if(!selected)return;const fresh=data.reservations.find(item=>Number(item.id)===Number(selected.id)&&Number(item.habitacion_id)===Number(selected.habitacion_id));if(fresh&&fresh!==selected)setSelected(fresh)},[data.reservations,selected?.id,selected?.habitacion_id])
  useEffect(()=>{if(draft&&!draft.cancellationPolicyId&&defaultPolicyId)setDraft(current=>({...current,cancellationPolicyId:defaultPolicyId}))},[defaultPolicyId,draft?.cancellationPolicyId])

  function showFormError(message){setFormError(message);if(formErrorTimer.current)clearTimeout(formErrorTimer.current);formErrorTimer.current=setTimeout(()=>setFormError(""),4200)}
  function changeSetting(name,value){if(name==="zoom"){value=normalizeZoom(value);setPreview(null)}if(name==="showFilters"&&value){setSettingsOpen(false);setPreview(null)}setSettings(current=>({...current,[name==="zoom"&&current.rangeDays!==52?"periodZoom":name]:value}))}
  useEffect(()=>{if(!active||selected||formOpen){setSettings(current=>current.showFilters?{...current,showFilters:false}:current);setSettingsOpen(false)}},[active,selected,formOpen]);
  function roomRate(roomIds){return uniqueIds(roomIds).reduce((sum,id)=>sum+(Number(data.rooms.find(room=>String(room.id)===id)?.precio)||0),0)}
  function makeDraft(roomId=defaultRoomId,start=today,end=addDays(start,1),roomIds=[roomId]){const ids=uniqueIds(roomIds.length?roomIds:[roomId]);return{firstName:"",lastName:"",email:"",phone:"",country:"",roomId:ids[0]||"",roomIds:ids,start,end,status:"confirmada",guests:1,rate:roomRate(ids),currency:"ARS",channel:"Walk-in",voucher:"",discountType:"none",discountValue:0,discountReason:"",discountReasonDetail:"",notes:"",cancellationPolicyId:defaultPolicyId}}
  function openFreshForm(roomId=defaultRoomId,start=today,end=addDays(start,1),roomIds=[roomId]){const roomSelectionManual=arguments.length>=2;if(!roomId)return data.setError("Primero configurá una habitación activa.");setPreview(null);setSelected(null);setRateMove(null);setRangeSelection(null);setSelecting(false);setDraft({...makeDraft(roomId,start,end,roomIds),...(!roomSelectionManual?{roomId:"",roomIds:[],rate:0}:{}),roomSelectionManual});setDrawerStep(0);setDraftState(roomSelectionManual?"Selección del Planning conservada · los cambios se guardan automáticamente":"Los cambios se guardan automáticamente en este dispositivo");setFormError("");data.setError("");setFormOpen(true)}
  function consumeQuoteSeed(){if(!quoteSeedKey||!data.rooms.length||typeof window==="undefined")return;let seed=null;try{const raw=window.localStorage.getItem(quoteSeedKey);if(!raw)return;seed=JSON.parse(raw);window.localStorage.removeItem(quoteSeedKey)}catch{return}const ids=uniqueIds(seed?.roomIds||[]).filter(id=>roomById.has(Number(id)));if(!ids.length)return data.setError("Las habitaciones del presupuesto ya no están disponibles para preparar la reserva.");const start=seed.start||today,end=seed.end&&seed.end>start?seed.end:addDays(start,1),base=makeDraft(ids[0],start,end,ids);setAnchor(start);setPreview(null);setSelected(null);setRateMove(null);setRangeSelection(null);setSelecting(false);setDraft({...base,...seed,roomId:ids[0],roomIds:ids,start,end,roomSelectionManual:true,cancellationPolicyId:seed?.cancellationPolicyId||base.cancellationPolicyId});setDrawerStep(0);setDraftState(`Datos precargados desde ${seed.quoteNumber||"presupuesto"}`);setFormError("");data.setError("");setFormOpen(true)}
  function openNewReservation(status="confirmada"){if(!defaultRoomId)return data.setError("Primero configurá una habitación activa.");if(draftKey)try{localStorage.removeItem(draftKey)}catch{}setHasSavedDraft(false);if(rangeSelection?.roomIds?.length)openFreshForm(rangeSelection.roomIds[0],rangeSelection.start,rangeSelection.end,rangeSelection.roomIds);else openFreshForm(defaultRoomId);if(status==="tentativa"){setDraft(current=>current?{...current,status:"tentativa"}:current);setDraftState("Reserva tentativa · pendiente de confirmación")}}
  const canOpenRecord=allowedViews.includes("reservations");
  useEffect(()=>{if(!active){setSelected(null);setPreview(null);setGroupsOpen(false)}},[active]);
  useEffect(()=>{if(!preview)return;const clear=()=>setPreview(null),escape=event=>{if(event.key==="Escape")clear()};window.addEventListener("scroll",clear,true);window.addEventListener("resize",clear);window.addEventListener("blur",clear);window.addEventListener("keydown",escape);return()=>{window.removeEventListener("scroll",clear,true);window.removeEventListener("resize",clear);window.removeEventListener("blur",clear);window.removeEventListener("keydown",escape)}},[preview]);
  function closePlanningRecord(){setSplitSuggestion(null);setSelected(null);setPreview(null);data.load(true)}
  function openReservationRecord(id,section){onNavigate?.("reservations",{reservationId:id,reservationTab:section==="folio"?"folio":null,restoreScroll:false});if(typeof window!=="undefined")requestAnimationFrame(()=>window.scrollTo({top:0,left:0,behavior:"auto"}))}
  useEffect(()=>{if(!newReservationRequest||!data.rooms.length||lastNewReservationRequest.current===newReservationRequest)return;lastNewReservationRequest.current=newReservationRequest;openNewReservation();if(newReservationGuest?.id)setDraft(d=>d?{...d,...guestSelectionDraft(newReservationGuest)}:d)},[newReservationRequest,data.rooms.length,defaultRoomId,newReservationGuest])
  useEffect(()=>{if(!quoteSeedKey||!data.rooms.length||typeof window==="undefined")return;const handler=()=>consumeQuoteSeed();handler();window.addEventListener("hl:pms-start-reservation-from-quote",handler);return()=>window.removeEventListener("hl:pms-start-reservation-from-quote",handler)},[quoteSeedKey,data.rooms.length])
  function clearDraft(){clearTimeout(draftTimer.current);draftTimer.current=null;clearReservationPending();if(draftKey)try{localStorage.removeItem(draftKey)}catch{}setHasSavedDraft(false);setDraft(null);setDraftState("");setFormError("")}
  function discardDraft(){if(saveLock.current)return;clearDraft();setFormOpen(false);setDrawerStep(0);data.setError("")}
  async function requestDiscard(){if(saveLock.current||saving)return;if(await confirmDiscardAsync(Boolean(formOpen&&draft)))discardDraft()}
  function nextStep(){if(drawerStep===0&&draft.end<=draft.start)return showFormError("La salida debe ser posterior a la entrada.");if(drawerStep===1&&!uniqueIds(draft.roomIds).length)return showFormError("Elegí al menos una habitación.");if(drawerStep===2&&(!String(draft.firstName||"").trim()||!String(draft.lastName||"").trim()))return showFormError("Completá nombre y apellido para continuar.");try{if(drawerStep===1)for(const id of uniqueIds(draft.roomIds))guestComposition(draft.roomAssignments?.[id]?.guests??0,draft.roomMinors?.[id]);if(drawerStep===2)guestDetailsPayload(draft)}catch(e){return showFormError(e.message)}setFormError("");data.setError("");setDrawerStep(step=>Math.min(3,step+1))}
  async function saveReservation(){if(saving||saveLock.current)return;const guest=`${draft?.firstName||""} ${draft?.lastName||""}`.trim();if(!String(draft?.firstName||"").trim()||!String(draft?.lastName||"").trim())return showFormError("Completá nombre y apellido para crear la reserva.");if(!draft?.cancellationPolicyId)return showFormError("Seleccioná una política de cancelación para esta reserva.");const discountType=draft?.discountType||"none",discountValue=Math.max(0,Number(draft?.discountValue)||0),hasDiscount=discountType!=="none"&&discountValue>0;if(hasDiscount&&!String(draft?.discountReason||"").trim())return showFormError("Indicá el motivo del descuento. El sistema no aplica descuentos sin una causa explícita.");if(hasDiscount&&draft?.discountReason==="other"&&!String(draft?.discountReasonDetail||"").trim())return showFormError("Especificá el motivo del descuento.");saveLock.current=true;setSaving(true);setFormError("");try{if(!draft?.quoteId){const{data:sourceSettings,error:sourceError}=await supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle();if(sourceError)throw Error("No se pudo verificar el origen. Volvé a intentar.");if(!validManualOrigin(reservationOrigins(sourceSettings?.settings?.reservation_sources),draft.channel))throw Error("El origen seleccionado ya no está activo. Volvé al primer paso y elegí otro.")}const selectedDraftIds=uniqueIds(draft?.roomIds?.length?draft.roomIds:[draft?.roomId]),normalizedRate=selectedDraftIds.reduce((sum,id)=>sum+(Number(draft?.roomAssignments?.[id]?.rate??data.rooms.find(room=>String(room.id)===id)?.precio)||0),0),quoteId=draft?.quoteId,created=await data.createReservation({...draft,rate:normalizedRate,guest});notifyPms(created.second_id?`Reservas ${created.id} y ${created.second_id} creadas.`:"Reserva creada correctamente.");clearDraft();setFormOpen(false);setDrawerStep(0);openReservationRecord(created.id,draft.afterCreate)}catch(err){notifyPms(err?.message||"No se pudo crear la reserva.",{tone:"error"});showFormError(err?.message||"No se pudo crear la reserva.")}finally{saveLock.current=false;setSaving(false)}}

  function showPreview(item,anchor){if(!item||!anchor||selected||formOpen||!active){setPreview(null);return}setPreview({item,anchor})}
  function selectReservation(item){setSplitSuggestion(null);setPreview(null);setRateMove(null);setFormOpen(false);setFormError("");setRangeSelection(null);setSelected(item)}
  const{beginDrag,beginResize,commitMove,dropReservation}=usePlanningMovement({propertyId,today,settings,data,roomById,canOpenRecord,diffDays,dragging,saving,setSaving,setDragging,setDropCell,setPreview,setRateMove,setSelected,setRangeSelection,setSplitSuggestion})

  function roomsBetween(anchorRoomId,currentRoomId){return planningRoomsBetween(selectableRooms,anchorRoomId,currentRoomId)}
  function beginRange(event,roomId,day){if(event.button!==0||dragging||event.detail>1)return;event.preventDefault();setPreview(null);setSelected(null);setRateMove(null);setRangeSelection({anchorRoomId:String(roomId),roomIds:[String(roomId)],anchorDay:day,start:day,end:addDays(day,1)});setSelecting(true)}
  function extendRange(roomId,day){if(!selecting)return;setRangeSelection(current=>{if(!current)return current;const roomIds=roomsBetween(current.anchorRoomId,roomId);if(day===current.anchorDay)return{...current,roomIds,start:current.anchorDay,end:addDays(current.anchorDay,1)};return day>current.anchorDay?{...current,roomIds,start:current.anchorDay,end:day}:{...current,roomIds,start:day,end:current.anchorDay}})}
  function finishRange(event){if(!selecting)return;event.stopPropagation();setSelecting(false)}
  function confirmRange(){if(!rangeSelection)return;const ids=uniqueIds(rangeSelection.roomIds);openFreshForm(ids[0],rangeSelection.start,rangeSelection.end,ids)}
  function cancelRange(){setSelecting(false);setRangeSelection(null)}

  const availableRooms=useMemo(()=>draft?data.rooms.map(room=>({...room,available:!availabilityReservations.some(item=>roomHas(item,room.id)&&overlaps(item,draft.start,draft.end))})):data.rooms,[data.rooms,availabilityReservations,draft])
  const selectedRooms=useMemo(()=>selected?uniqueIds([...(selected._reservation_room_ids||[]),selected.habitacion_id,...(selected.habitaciones_ids||[])]).map(id=>roomById.get(Number(id))).filter(Boolean):[],[selected,roomById])
  const nights=draft?Math.max(1,diffDays(draft.start,draft.end)):1,total=draft?(Number(draft.rate)||0)*nights:0,visibleLabel=`${shortDate(days[0])} — ${shortDate(days.at(-1))}`

  return <section className={s.page} data-planning-workspace style={{"--day-width":`${dayWidth}px`,"--room-width":settings.expanded?"178px":"150px"}}><PlanningToolbar grouped={roomGroups.some(group=>!group.flat)} groupsCollapsed={roomGroups.length>0&&roomGroups.every(group=>collapsedGroups[group.key])} onToggleGroups={searchActive||rangeSelection?null:()=>setCollapsedGroups(roomGroups.every(group=>collapsedGroups[group.key])?{}:Object.fromEntries(roomGroups.map(group=>[group.key,true])))} anchor={anchor} setAnchor={setAnchor} today={today} visibleLabel={visibleLabel} days={days} addDays={addDays} query={query} setQuery={setQuery} roomQuery={roomQuery} setRoomQuery={setRoomQuery} typeFilter={typeFilter} setTypeFilter={setTypeFilter} channelFilter={channelFilter} setChannelFilter={setChannelFilter} statusFilter={statusFilter} setStatusFilter={setStatusFilter} roomTypes={roomTypes} channels={channels} settings={settings} zoomLocked={Boolean(dragging||selecting||selected||formOpen||rateMove||saving)} changeSetting={changeSetting} settingsOpen={settingsOpen} setSettingsOpen={setSettingsOpen} setPreview={setPreview} onRefresh={()=>{groups.refresh();data.load()}} onGroups={allowedViews.includes("groups")?()=>{setPreview(null);setGroupsOpen(true)}:null} onNewReservation={()=>openNewReservation()} onTentativeReservation={()=>openNewReservation("tentativa")} onQuickBlock={reason=>setQuickBlockRequest({reason,range:rangeSelection})} hasRange={Boolean(rangeSelection)} quickActionsDisabled={!active||data.loading||!data.rooms.length||Boolean(dragging||selecting||selected||formOpen||rateMove||saving)}/>{query.trim()||statusFilter!=="all"||channelFilter!=="all"?<div role="status" style={{padding:"4px 12px",fontSize:12,color:"var(--muted)"}}>{searchMatches?`${searchMatches} coincidencia${searchMatches===1?"":"s"} en el período y filtros actuales`:"Sin coincidencias en el período y filtros actuales"} · Las demás reservas siguen visibles.</div>:null}{data.error&&!formOpen?<div className={s.error}>{data.error}</div>:null}{saving&&!formOpen&&!rateMove?<div className={s.savingBar}>Guardando cambios…</div>:null}{data.loading?<div className={s.error}>Cargando Planning…</div>:!data.rooms.length?<div className={s.error}>No hay habitaciones activas.</div>:<PlanningCalendar groupInventory={groups} onGroupDay={allowedViews.includes("groups")?setGroupsOpen:null} onZoom={value=>changeSetting("zoom",value)} zoomLocked={!active||Boolean(selected||formOpen||rateMove||saving||selecting||settingsOpen||settings.showFilters)} quickBlockRequest={quickBlockRequest} onQuickBlockHandled={()=>setQuickBlockRequest(null)} property={property} days={days} today={today} settings={settings} roomOrder={roomOrder} setRoomOrder={setRoomOrder} roomQuery={roomQuery} setRoomQuery={setRoomQuery} rooms={visibleRooms} allRooms={data.rooms} roomGroups={roomGroups} selectableRooms={selectableRooms} collapsedGroups={searchActive?{}:collapsedGroups} groupToggleDisabled={Boolean(searchActive||dragging||selecting||rangeSelection||saving||selected||formOpen||rateMove)} onToggleGroup={toggleRoomGroup} canOpenHousekeeping={allowedViews.includes("housekeeping")&&Boolean(onNavigate)} onHousekeeping={roomId=>onNavigate?.("housekeeping",{housekeepingRoomId:roomId,restoreScroll:false})} availabilityReservations={availabilityReservations} visibleReservations={visibleReservations} selected={selected} dragging={dragging} dropCell={dropCell} rangeSelection={rangeSelection} onRoom={openFreshForm} onBeginRange={beginRange} onExtendRange={extendRange} onFinishRange={finishRange} onDropCell={setDropCell} onDrop={dropReservation} onSelect={selectReservation} onDrag={beginDrag} onResize={beginResize} onPreview={showPreview} onConfirmRange={confirmRange} onCancelRange={cancelRange}/>}{groupsOpen&&active&&allowedViews.includes("groups")?<PlanningGroupsPanel today={today} initialDay={typeof groupsOpen==="string"?groupsOpen:""} refreshCounts={groups.refresh} key={propertyId} propertyId={propertyId} days={days} onClose={()=>setGroupsOpen(false)} onManage={()=>{setGroupsOpen(false);onNavigate?.("groups",{restoreScroll:false})}}/>:null}<ReservationPreview preview={active&&!selected&&!formOpen&&!rateMove&&!dragging&&!settings.showFilters&&!settingsOpen?preview:null}/><PlanningRateChangeDialog change={rateMove} saving={saving} onKeep={()=>commitMove(rateMove,false)} onReprice={()=>commitMove(rateMove,true)} onCancel={()=>{if(!saving)setRateMove(null)}}/>{selected&&!formOpen&&active&&canOpenRecord?<PlanningReservationSheet inventory={data.rooms} today={today} key={propertyId+":"+selected.id+":"+selected.habitacion_id} item={selected} room={roomById.get(Number(selected.habitacion_id))} rooms={selectedRooms} suggestedSplitRoomId={splitSuggestion} pins={settings.pinnedActions} onPinsChange={value=>changeSetting("pinnedActions",value)} propertyId={propertyId} allowedViews={allowedViews} onClose={closePlanningRecord} onLocate={()=>{const segment=String(selected.id)+":"+String(selected.habitacion_id);closePlanningRecord();requestAnimationFrame(()=>{const el=Array.from(document.querySelectorAll("[data-planning-segment]")).find(node=>node.dataset.planningSegment===segment);el?.scrollIntoView({block:"nearest",inline:"nearest"});el?.focus({preventScroll:true})})}} onNavigate={(target,options)=>{closePlanningRecord();if(target!=="planning")onNavigate?.(target,options)}} onOpenFull={()=>{closePlanningRecord();openReservationRecord(selected.id)}}/>:selected&&!formOpen&&active?<ReservationDetailDrawer selected={selected} room={roomById.get(Number(selected.habitacion_id))} rooms={selectedRooms} onClose={()=>setSelected(null)} />:null}{formOpen&&draft?<CreateReservationDrawer propertyId={propertyId} draft={draft} setDraft={setDraft} drawerStep={drawerStep} setDrawerStep={setDrawerStep} draftState={draftState} externalError={formError} availableRooms={availableRooms} roomById={roomById} cancellationPolicies={data.cancellationPolicies||[]} nights={nights} total={total} saving={saving} onClose={requestDiscard} onDiscard={requestDiscard} onNext={nextStep} onSave={saveReservation}/>:null}{zoomTest&&active&&!data.loading&&data.rooms.length>0?<PlanningZoomCheck/>:null}</section>
}


// Staging-only browser regression. No writes to user preferences or hotel data.
function PlanningZoomCheck(){
 const [summary,setSummary]=useState("Verificando zoom…")
 const report=useRef(null)
 useEffect(()=>{
  const host=report.current.closest("[data-planning-workspace]")
  const grid=host.querySelector("[data-planning-zoom-grid]")
  if(!grid)return
  const [minus,reset,plus]=host.querySelectorAll('[aria-label="Zoom del Planning"] button')
  const date=grid.querySelector("[data-planning-date-cell]"),cell=grid.querySelector("[data-planning-cell]")
  const width=node=>node?.getBoundingClientRect().width.toFixed(1)||"?"
  const testHit=button=>{
   const r=button.getBoundingClientRect()
   return !button.disabled&&button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
  }
  const wheel=(delta,mode=0)=>{
   const box=grid.getBoundingClientRect()
   const clientX=box.left+grid.clientWidth*.62,clientY=box.top+grid.clientHeight*.5
   const target=document.elementFromPoint(clientX,clientY)
   if(!target||!grid.contains(target))return "fuera"
   const ev=new WheelEvent("wheel",{clientX,clientY,deltaY:delta,deltaMode:mode,bubbles:true,cancelable:true})
   return target.dispatchEvent(ev)?"sin capturar":"capturada"
  }
  const rows=[],cases=[
   ["Inicio",()=>"botones "+[minus,plus].map(testHit).join("/")],
   ["Acercar",()=>plus.click()],["Alejar",()=>minus.click()],["Alejar",()=>minus.click()],
   ["Restablecer",()=>reset.click()],["Rueda ↑",()=>wheel(-100)],["Rueda ↓",()=>wheel(100)],
   ["Rueda ↑ línea",()=>wheel(-1,1)],["Rueda ↓ línea",()=>wheel(1,1)],
   ["Restablecer",()=>reset.click()],["Doble +",()=>{plus.click();plus.click()}]
  ]
  let timer,cancelled=false
  const run=()=>{
   if(cancelled||!grid.isConnected||!cases.length)return
   const [label,execute]=cases.shift(),info=execute()
   timer=setTimeout(()=>{
    if(cancelled)return
    rows.push([label,reset.textContent,width(date),width(cell),info].join("  "))
    setSummary(rows.join("\n"))
    run()
   },240)
  }
  timer=setTimeout(run,900)
  return()=>{cancelled=true;clearTimeout(timer)}
 },[])
 return <output ref={report} style={{position:"fixed",bottom:12,left:15,zIndex:1000,whiteSpace:"pre",pointerEvents:"none",font:"13px/1.45 monospace",padding:12,background:"#152940",color:"white",borderRadius:8}}>{"Prueba · % · fecha (px) · celda (px)\n"+summary}</output>
}
