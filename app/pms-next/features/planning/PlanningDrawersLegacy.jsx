"use client"
import {holdFor,pickHold,stayIssue} from "./starterStay.mjs"
import {HoldChoice,RoomTiming} from "./StayChoices"

import{useEffect,useRef,useState}from"react"
import{reservationAvailabilityState,validStayDate,validStayRange,reservationSelectionReady}from"./reservationAvailability.mjs"
import s from"./planning.module.css"
import a from"./reservation-availability.module.css"
import w from"./reservationWizard.module.css"
import{selectableReservationRoom,selectionRate}from"./reservationCategoryModel.mjs"
import ReservationDailyCalendar from"./ReservationDailyCalendar"
import ReservationRoomPicker from"./ReservationRoomPicker"
import ReservationExtrasPicker from"./ReservationExtrasPicker"
import{extraQuote}from"./reservationExtrasModel.mjs"
import ConsecutiveDrawer,{ConsecutiveChoice}from"./ConsecutiveDrawer"
import{validAges}from"./childOccupancy.mjs"
import StaySearch from"./StaySearch"
import ReservationHolder from"./ReservationHolder"
import ReservationStaySummary from"./ReservationStaySummary"
import RoomingEditor from"./RoomingEditor"
import useReservationTaxConfig from"./useReservationTaxConfig"
import useReservationOrigins from"./useReservationOrigins"
import ReservationInventorySets from"./ReservationInventorySets"
import{validManualOrigin,initialManualOrigin}from"../../core/reservationOrigins.mjs"
import ReservationConfirmationReview from"./ReservationConfirmationReview"
import ReservationPolicyReview from"./ReservationPolicyReview"
import ReservationDiscountEditor from"./ReservationDiscountEditor"
import ReservationDirectPlanPicker from"./ReservationDirectPlanPicker"
import{roomRequest,prices}from"./roomPlanModel.mjs"
import{explicitPolicy}from"./reservationPolicyReview.mjs"
import{finalPriceFromNet}from"../../core/priceTax"

const DAY=86400000
const fromKey=value=>{const[y,m,d]=String(value).split("-").map(Number);return new Date(y,m-1,d,12)}
const pad=value=>String(value).padStart(2,"0")
const keyFromDate=date=>`${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`
const addDays=(value,amount)=>keyFromDate(new Date(fromKey(value).getTime()+amount*DAY))
const diffDays=(a,b)=>Math.round((fromKey(b)-fromKey(a))/DAY)
const longDate=value=>validStayDate(value)?new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short",year:"numeric"}).format(fromKey(value)).replace(".",""):"—"
const money=(value,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:2}).format(Number(value)||0)
const STEPS=["Estadía","Habitaciones","Titular","Confirmación"]
const uniqueIds=values=>[...new Set((values||[]).filter(Boolean).map(value=>String(value)))]
const roomCapacity=room=>Math.max(1,Number(room?.capacidad)||1)
export{ReservationDetailDrawer}from"./ReservationDetailDrawer"

export function CreateReservationDrawer({capacitySnapshot,propertyId,draft,setDraft,drawerStep,setDrawerStep,draftState,externalError="",availableRooms,dailySnapshot,availabilityStatus="ready",rateStatus="ready",onRetryAvailability,roomById,cancellationPolicies=[],nights,total,saving,onClose,onDiscard,onNext,onSave}){
  if(!draft)return null
  const agesOk=!!draft.quoteId||validAges(draft)&&!(draft.sharedCount>draft.guests-draft.minorCount)
  const guests=Math.max(1,Number(draft.guests)||1)
  const effectiveRooms=availableRooms
  const sortedRooms=effectiveRooms
  const availabilityKey=sortedRooms.map(room=>`${room.id}:${room.available?1:0}:${room.estado||""}:${room.capacidad||1}:${Number(room.precio)||0}`).join("|")
  const commercialCategories=[...new Set(effectiveRooms.map(room=>String(room.tipo||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"es"))
  const rawSelectedRoomIds=uniqueIds(draft.roomIds?.length?draft.roomIds:[draft.roomId])
  const selectedRoomIds=rawSelectedRoomIds.filter(id=>{const room=effectiveRooms.find(item=>String(item.id)===id);return selectableReservationRoom(room)})
  const selectedRooms=selectedRoomIds.map(id=>roomById.get(Number(id))).filter(Boolean)
  const roomNames=selectedRooms.map(room=>room.nombre),capacity=selectedRooms.reduce((sum,room)=>sum+roomCapacity(room),0)
  const invalidSelectedRooms=effectiveRooms.filter(room=>rawSelectedRoomIds.includes(String(room.id))&&(!selectableReservationRoom(room))),hasInvalidSelection=invalidSelectedRooms.length>0
  const availability=reservationAvailabilityState({status:availabilityStatus,rooms:effectiveRooms,selectedIds:selectedRoomIds,guests}),availabilityKind=availability.kind,availabilityLabel=({unavailable:"Sin disponibilidad",capacity:"Capacidad insuficiente",loading:"Consultando disponibilidad…",error:"No se pudo verificar",invalid:"Revisá las fechas",available:"Elegí habitaciones"})[availabilityKind]||"Consultando disponibilidad…"
  const selectionReady=reservationSelectionReady({rooms:effectiveRooms,selectedIds:rawSelectedRoomIds,guests});
  const rateMissing=selectedRooms.some(room=>room.calendarRateMissing&&!draft.roomAssignments?.[String(room.id)]?.manualRate),baseReady=availability.showPrice&&selectionReady&&rateStatus==="ready"&&!rateMissing,priceLabel=rateStatus==="loading"?"Consultando tarifas…":rateStatus==="error"?"No se pudo verificar tarifa":rateMissing?"Falta configurar tarifa":availabilityLabel;
  const[localError,setLocalError]=useState("")
  const taxConfig=useReservationTaxConfig(selectedRoomIds[0]||rawSelectedRoomIds[0],setDraft,propertyId)
  const originState=useReservationOrigins(propertyId),originInitialized=useRef(false),originValid=Boolean(draft.quoteId)||originState.status==="ready"&&validManualOrigin(originState.origins,draft.channel),originMessage=originState.status==="loading"?"Cargando orígenes…":originState.status==="error"?"No se pudieron cargar los orígenes.":"Elegí un origen activo para continuar."
  const errorTimer=useRef(null),bodyRef=useRef(null)
  useEffect(()=>{if(bodyRef.current)bodyRef.current.scrollTop=0},[drawerStep])
  const request=roomRequest(draft,selectedRoomIds),planBlocked=Boolean(draft.quoteId)||(draft.discountType||"none")!=="none"&&Number(draft.discountValue)>0
  const hasPlans=Object.values(draft.roomPlans||{}).some(Boolean)
  const planValid=planBlocked?!hasPlans&&(draft.quoteId||request.ready):request.ready&&draft.planKey===request.key&&!draft.planReview?.length&&(!draft.planPolicy||draft.cancellationPolicyId===draft.planPolicy)
  const priceReady=drawerStep>0&&baseReady&&planValid,price=prices(draft,selectedRoomIds,nights),grossTotal=hasPlans&&planValid?price.after:Number(draft.rate||0)*Math.max(1,nights)
  const discountType=draft.discountType||"none",discountValue=Math.max(0,Number(draft.discountValue)||0)
  const discountAmount=discountType==="percent"?Math.min(grossTotal,grossTotal*Math.min(100,discountValue)/100):discountType==="amount"?Math.min(grossTotal,discountValue):0
  const lodgingNet=Math.max(0,grossTotal-discountAmount),taxEnabled=taxConfig.enabled!==false,vatRate=taxEnabled?Math.max(0,Number(taxConfig.vat_rate)||0):0;const [extrasValid,setExtrasValid]=useState(false);let extraCalc={net:0,tax:0,total:0};try{extraCalc=extraQuote(draft.extraLines||[],Math.max(1,nights),vatRate)}catch{}const netTotal=lodgingNet+extraCalc.net,vatAmount=(taxEnabled?Math.round(lodgingNet*vatRate)/100:0)+extraCalc.tax,totalWithTax=Math.round((netTotal+vatAmount)*100)/100,visibleError=localError||externalError||(!originValid&&drawerStep>0?originMessage:""),finalRateCaption="Base por noche"
  const discountReasonMissing=discountAmount>0&&(!String(draft.discountReason||"").trim()||(draft.discountReason==="other"&&!String(draft.discountReasonDetail||"").trim()))
  const stayLabel=validStayRange(draft.start,draft.end)?`${longDate(draft.start)} — ${longDate(draft.end)}`:"Fechas por confirmar"
  const selectedPolicy=explicitPolicy(cancellationPolicies,draft.cancellationPolicyId)

  function showError(message){setLocalError(message);if(errorTimer.current)clearTimeout(errorTimer.current);errorTimer.current=setTimeout(()=>setLocalError(""),3600)}
  const groupHold=holdFor(draft),issue=stayIssue(draft,selectedRoomIds,selectedRooms)
  function changeHold(hold){
   if(draft.extraLines?.length)return showError("Quitá los servicios iniciales antes de cambiar el cupo.")
   setLocalError("");setDraft(d=>pickHold(d,hold))
  }
  function next(){if(drawerStep>0&&issue)return showError(issue);if(saving||!agesOk)return;if(!originValid)return showError(originMessage);if(!availability.canContinue)return showError(availabilityLabel);if(drawerStep===1&&(!selectionReady||hasInvalidSelection))return showError("Elegí habitaciones disponibles con capacidad suficiente para continuar.");if(drawerStep===1&&!priceReady)return showError("Configurá la tarifa de las fechas o ingresá una tarifa manual para esta reserva cuando esté permitido.");if(drawerStep===2&&(!String(draft.firstName||"").trim()||!String(draft.lastName||"").trim()))return showError("Completá nombre y apellido para continuar.");setLocalError("");onNext()}

  useEffect(()=>()=>{if(errorTimer.current)clearTimeout(errorTimer.current)},[])
  useEffect(()=>{if(originState.status!=="ready"||originInitialized.current)return;originInitialized.current=true;if(draft.quoteId)return;setDraft(current=>({...current,channel:initialManualOrigin(originState.origins,current.channel),country:current.country||(!current.guestProfileId?originState.country:"")}))},[originState.status,originState.origins,originState.country,draft.quoteId,setDraft])
  useEffect(()=>{
    if(draft.splitStay&&drawerStep===0){setDraft(d=>({...d,splitStay:null,roomIds:[],roomId:"",roomAssignments:{},rate:0}));return}
    if(availabilityStatus!=="ready"||draft.quoteId||draft.splitStay)return
    const current=uniqueIds(draft.roomIds?.length?draft.roomIds:[draft.roomId])
    const valid=current.filter(id=>{const room=effectiveRooms.find(item=>String(item.id)===id);return selectableReservationRoom(room)})
    const isGroup=current.length>1
    const manual=Boolean(draft.roomSelectionManual)
    let next
    if(isGroup)next=valid
    else if(manual)next=valid
    else next=[]
    if(current.length===next.length&&current.every((id,index)=>id===next[index]))return
    const nextRate=selectionRate(next,draft.roomAssignments,roomById)
    setDraft(currentDraft=>({...currentDraft,roomIds:next,roomId:next[0]||"",rate:nextRate,roomSelectionManual:manual}))
  },[draft.start,draft.end,draft.guests,availabilityKey,availabilityStatus])

  function toggleRoom(room){if(draft.quoteId)return;const id=String(room.id),current=uniqueIds(draft.roomIds?.length?draft.roomIds:[draft.roomId]),isSelected=current.includes(id),unavailable=!selectableReservationRoom(room);if(unavailable||(!isSelected&&current.length>=5))return;const next=isSelected?current.filter(value=>value!==id):[...current,id],nextRate=selectionRate(next,draft.roomAssignments,roomById);setDraft(currentDraft=>({...currentDraft,roomIds:next,roomId:next[0]||"",rate:nextRate,roomSelectionManual:true}))}
  function addRooms(ids){if(draft.quoteId||availabilityStatus!=="ready"||rateStatus!=="ready")return;const validIds=uniqueIds(ids).filter(id=>effectiveRooms.some(room=>String(room.id)===id&&selectableReservationRoom(room)&&!room.calendarRateMissing&&!room.commercialRestriction));if(validIds.length!==uniqueIds(ids).length)return;setDraft(current=>{const next=uniqueIds([...(current.roomIds?.length?current.roomIds:[current.roomId]),...validIds]);if(next.length>5)return current;return {...current,roomIds:next,roomId:next[0]||"",rate:next.reduce((sum,id)=>sum+(Number(current.roomAssignments?.[id]?.rate??roomById.get(Number(id))?.precio)||0),0),roomSelectionManual:true}})}
  const title=drawerStep===0?"Datos de la estadía":drawerStep===1?"Habitaciones y tarifas":drawerStep===2?"Titular y servicios":"Revisá la reserva"
  const errorStyle={margin:"0 0 12px",padding:"10px 12px",border:"1px solid color-mix(in srgb,var(--red) 42%,var(--line))",borderRadius:9,background:"color-mix(in srgb,var(--red) 8%,var(--panelSolid))",color:"var(--red)",fontSize:11,fontWeight:800,boxShadow:"0 8px 18px color-mix(in srgb,var(--red) 8%,transparent)"}
  const sectionStyle={padding:"11px",border:"1px solid var(--line)",borderRadius:10,background:"color-mix(in srgb,var(--bg) 48%,var(--panelSolid))"}
  if(draft.splitStay&&drawerStep>0)return <ConsecutiveDrawer {...{propertyId,draft,setDraft,drawerStep,setDrawerStep,visibleError,cancellationPolicies,originValid,selectedPolicy,saving,onClose,onDiscard,onNext,onSave,taxConfig}}/>
  return <div className={`${s.drawerShade} ${w.shade}`} onMouseDown={event=>!saving&&event.target===event.currentTarget&&onClose()}><aside className={`${s.createDrawer} ${w.drawer}`} role="dialog" aria-modal="true" aria-label="Crear reserva"><header className={s.drawerHeader}><div><small>Nueva reserva · Paso {drawerStep+1} de 4</small><h2>{title}</h2>{draftState&&<p>{draftState}</p>}</div><button className={s.close} aria-label="Cerrar nueva reserva" disabled={saving} onClick={onClose}>×</button></header><nav className={s.stepNav} aria-label="Pasos de nueva reserva">{STEPS.map((step,index)=><button key={step} className={index===drawerStep?s.stepActive:index<drawerStep?s.stepDone:""} aria-current={index===drawerStep?"step":undefined} disabled={saving||index>drawerStep} onClick={()=>{setLocalError("");setDrawerStep(index)}}><span>{index<drawerStep?"✓":index+1}</span>{step}</button>)}</nav><div className={w.wizardLayout}><div className={s.drawerBody} ref={bodyRef}>{visibleError?<div style={errorStyle} role="alert">{visibleError}</div>:null}
    {drawerStep===0?<div className={s.stepPanel}><StaySearch {...{propertyId,draft,setDraft,originState,originValid,originMessage,nights,addDays}}/><HoldChoice draft={draft} capacity={capacitySnapshot} change={changeHold}/><section className={a.stayAvailability} data-kind={availabilityKind} role="status" aria-live="polite"><span className={a.stayAvailabilityIcon} aria-hidden="true">{availabilityKind==="available"?"✓":availabilityKind==="loading"?"…":"!"}</span><div><b>{availabilityKind==="available"?`${availability.count} habitación${availability.count===1?"":"es"} disponible${availability.count===1?"":"s"}`:availabilityLabel}</b><p>{availabilityKind==="unavailable"?"No hay habitaciones vendibles para toda la estadía por ocupación, bloqueo o restricción comercial. Revisá las alternativas o modificá las fechas.":availabilityKind==="capacity"?`Quedan ${availability.count} habitaciones con capacidad total para ${availability.capacity} huéspedes. Cambiá la cantidad de huéspedes o las fechas.`:availabilityKind==="loading"?"Revisando reservas y bloqueos para las fechas elegidas.":availabilityKind==="error"?"No pudimos consultar la disponibilidad. Volvé a intentar.":availabilityKind==="invalid"?"La salida debe ser posterior a la entrada.":availability.showPrice?"Podés continuar y revisar las habitaciones.":"Podés continuar y combinar habitaciones para todos los huéspedes."}</p>{availabilityKind==="error"&&onRetryAvailability?<button type="button" onClick={onRetryAvailability}>Reintentar</button>:null}</div></section>{!draft.quoteId&&!groupHold&&agesOk&&dailySnapshot&&["unavailable","capacity"].includes(availabilityKind)&&<ConsecutiveChoice {...{draft,setDraft,dailySnapshot,guests,taxConfig}} disabled={saving||!agesOk||!originValid} proceed={()=>{setLocalError("");setDrawerStep(1)}}/>}{!draft.quoteId&&validStayRange(draft.start,draft.end)&&<details className={w.unavailable}><summary>Consultar disponibilidad por noche</summary><ReservationDailyCalendar key={draft.start+":"+draft.end} snapshot={dailySnapshot} start={draft.start} end={draft.end} guests={guests} formatNet={value=>money(finalPriceFromNet(value,taxConfig),draft.currency)} loading={availabilityStatus==="loading"||rateStatus==="loading"}/></details>}</div>:null}
    {drawerStep===1?<div className={s.stepPanel}><section className={w.chapter}><h3>{groupHold?"Cupo de "+groupHold.name+" · "+groupHold.category:"Habitaciones disponibles"}</h3><ReservationInventorySets sets={originState.sets} rooms={effectiveRooms} selected={selectedRoomIds} onAdd={addRooms} ready={availabilityStatus==="ready"&&rateStatus==="ready"} locked={Boolean(draft.quoteId)}/><ReservationRoomPicker minorCount={draft.minorCount||0} propertyId={propertyId} promoCode={draft.directPlanCode||""} allowOffers={!planBlocked} dailySnapshot={dailySnapshot} formatNet={value=>money(finalPriceFromNet(value,taxConfig),draft.currency)} start={draft.start} end={draft.end} nights={nights} rooms={effectiveRooms} selectedIds={selectedRoomIds} selectedNames={roomNames} capacity={capacity} guests={guests} roomPlans={priceReady?draft.roomPlans:{}} currency={draft.currency} finalRateCaption={finalRateCaption} formatRate={room=>money(finalPriceFromNet(selectedRoomIds.includes(String(room.id))?draft.roomAssignments?.[String(room.id)]?.rate??room.precio:room.precio,taxConfig),draft.currency)} onToggle={toggleRoom} onAdd={addRooms} locked={Boolean(draft.quoteId)}/><RoomTiming {...{draft,setDraft}} capacity={capacitySnapshot} rooms={selectedRooms} ids={selectedRoomIds}/></section>{!selectedRoomIds.length?<p className={s.stepHelp}>Elegí una habitación disponible o cambiá las fechas.</p>:<section className={w.chapter}><h3>Distribución de huéspedes y camas</h3><RoomingEditor showGuestComposition={!draft.quoteId} draft={draft} setDraft={setDraft} rooms={selectedRooms} categories={commercialCategories} currency={draft.currency} editableRate={!draft.quoteId}/></section>}{baseReady&&<ReservationDirectPlanPicker {...{propertyId,draft,setDraft,request,nights}} rooms={selectedRooms} policies={cancellationPolicies} format={v=>money(finalPriceFromNet(v,taxConfig),draft.currency)} blocked={planBlocked}/>}</div>:null}
    {drawerStep===2?<div className={s.stepPanel}><ReservationHolder {...{propertyId,draft,setDraft}}/><div className={s.formGrid}><label>Estado comercial<select value={draft.status} onChange={event=>setDraft(current=>({...current,status:event.target.value}))}><option value="confirmada">Venta · confirmada</option><option value="pendiente">Preventa · pendiente de confirmación</option><option value="tentativa">Preventa · tentativa</option></select></label></div>{(draft.deferRoom||groupHold)&&!draft.extraLines?.length?<p>Podés agregar servicios desde el folio una vez creada la reserva.</p>:<ReservationExtrasPicker propertyId={propertyId} draft={draft} setDraft={setDraft} roomCount={selectedRoomIds.length} nights={Math.max(1,nights)} vatRate={vatRate} saving={saving} onValidity={setExtrasValid}/>}</div>:null}
    {drawerStep===3?<div className={s.stepPanel}>{!draft.quoteId&&<button type="button" className={s.secondary} onClick={()=>setDrawerStep(1)} disabled={saving}>Revisar tarifas y promociones</button>}{groupHold&&<p>Se utilizará una habitación del cupo de <b>{groupHold.name}</b>.</p>}{draft.deferRoom&&<p>El número se asignará en Planning antes del ingreso.</p>}<ReservationConfirmationReview draft={draft} setDraft={setDraft} saving={saving} rooms={selectedRooms} nights={nights} total={totalWithTax} priceReady={priceReady} extrasReady={!(draft.extraLines||[]).length||extrasValid}/><div className={s.formGrid}><label className={s.fullField}>Política de cancelación<select value={draft.cancellationPolicyId||""} disabled={Boolean(draft.planPolicy)} onChange={event=>setDraft(current=>({...current,cancellationPolicyId:event.target.value}))}><option value="">Seleccionar política</option>{cancellationPolicies.map(policy=><option key={policy.id} value={policy.id}>{policy.name}{policy.is_default?" · Predeterminada":""}</option>)}</select></label></div><ReservationPolicyReview policy={selectedPolicy} total={totalWithTax} priceReady={priceReady&&(!(draft.extraLines||[]).length||extrasValid)} currency={draft.currency}/>{hasPlans?<p>Los planes no se acumulan con descuentos manuales. Para aplicar uno, elegí la tarifa base en Habitaciones.</p>:<ReservationDiscountEditor {...{draft,setDraft,sectionStyle,discountAmount,discountType,discountValue,lodgingNet}}/>}{taxEnabled?<div className={w.chapter}><b style={{fontSize:11.5}}>Detalle fiscal · incluido en el precio final</b><div style={{display:"grid",gap:6,marginTop:9}}><div style={{display:"flex",justifyContent:"space-between",gap:12,fontSize:10.5}}><span style={{color:"var(--muted)"}}>Base sin IVA</span><b>{money(netTotal,draft.currency)}</b></div><div style={{display:"flex",justifyContent:"space-between",gap:12,fontSize:10.5}}><span style={{color:"var(--muted)"}}>IVA {vatRate}%</span><b>{money(vatAmount,draft.currency)}</b></div><div style={{display:"flex",justifyContent:"space-between",gap:12,paddingTop:7,borderTop:"1px solid var(--line)",fontSize:12}}><strong>Precio final</strong><strong>{money(totalWithTax,draft.currency)}</strong></div></div></div>:<div style={{...sectionStyle,marginTop:10}}><b style={{fontSize:11}}>Impuestos desactivados</b></div>}<label className={s.fullField} style={{display:"grid",gap:5,marginTop:10}}>Notas internas<textarea rows="4" value={draft.notes} onChange={event=>setDraft(current=>({...current,notes:event.target.value}))} placeholder="Pedidos, observaciones o información interna"/></label></div>:null}
  </div><ReservationStaySummary {...{drawerStep,saving}} edit={i=>{setLocalError("");setDrawerStep(i)}} draft={draft} priceReady={priceReady} totalWithTax={totalWithTax} stayLabel={stayLabel} validDates={validStayRange(draft.start,draft.end)} nights={nights} guests={guests} selectedRoomIds={selectedRoomIds} roomNames={draft.deferRoom?selectedRooms.map(room=>room.tipo+" · Por asignar"):roomNames} grossTotal={grossTotal} planDelta={hasPlans?price.delta:0} extrasNet={extraCalc.net} discountAmount={discountAmount} taxEnabled={taxEnabled} vatRate={vatRate} vatAmount={vatAmount}/></div><footer className={s.drawerFooter}><div><button className={s.dangerLink} disabled={saving} onClick={onDiscard}>Descartar</button>{drawerStep>0?<button disabled={saving} onClick={()=>{setLocalError("");setDrawerStep(step=>Math.max(0,step-1))}}>Atrás</button>:null}</div><div className={s.totalFooter}><span aria-live="polite" className={a.stayFooterStatus} data-kind={availabilityKind}><small>{priceReady?"Precio final":"Disponibilidad"}</small><b>{priceReady?money(totalWithTax,draft.currency):drawerStep===1&&baseReady?"Revisá las tarifas":availability.canContinue?priceLabel:availabilityLabel}</b></span>{drawerStep<3?<button className={`${s.primary} ${a.availabilityAction}`} disabled={saving||!agesOk||(drawerStep===2&&draft.extraLines?.length>0&&!extrasValid)||!originValid||!availability.canContinue||(drawerStep>0&&(!selectionReady||hasInvalidSelection||!priceReady))} onClick={next}>{["Ver habitaciones","Cargar titular","Revisar reserva"][drawerStep]}</button>:<button className={`${s.primary} ${a.availabilityAction}`} disabled={saving||!originValid||!planValid||!priceReady||!selectionReady||hasInvalidSelection||!String(draft.firstName||"").trim()||!String(draft.lastName||"").trim()||!selectedPolicy||discountReasonMissing||((draft.extraLines||[]).length>0&&!extrasValid)} onClick={()=>originValid&&(issue?showError(issue):onSave())}>{saving?"Creando…":"Crear reserva"}</button>}</div></footer></aside></div>
}
