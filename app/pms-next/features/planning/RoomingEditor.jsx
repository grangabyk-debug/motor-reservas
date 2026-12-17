"use client"

import{useEffect}from"react"
import{roomBedOptions,chooseRooming,bedKey,bedLabel}from"../../../../lib/bookingBeds.mjs"
import{roomCleaningStatus}from"./reservationGuestModel.mjs"
import v from"./roomingEditor.module.css"

const money=(value,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:0}).format(Number(value)||0)
const roomCapacity=room=>Math.max(1,Number(room?.capacidad)||1)
const idsOf=rooms=>(rooms||[]).map(room=>String(room.id))
const clamp=(value,min,max)=>Math.min(max,Math.max(min,Number(value)||0))
const clean=value=>String(value||"").trim()
const normalize=value=>clean(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()

const defaultBeds=chooseRooming
const fitBeds=(room,guests,matrimonial,individual)=>chooseRooming(room,guests,{matrimonial,individual})
function makeAssignment(room,guests){const beds=defaultBeds(room,guests);return{soldAs:clean(room?.tipo)||"Habitación",guests:clamp(guests,0,roomCapacity(room)),matrimonial:beds.matrimonial,individual:beds.individual,rate:Number(room?.precio)||0,manualRate:false}}
function distributedGuests(rooms,total){
  const result=new Map(),capacities=new Map(rooms.map(room=>[String(room.id),roomCapacity(room)])),remaining={value:Math.max(0,Number(total)||0)}
  rooms.forEach(room=>result.set(String(room.id),0))
  for(const room of rooms){if(remaining.value<=0)break;const id=String(room.id);if(capacities.get(id)>0){result.set(id,1);remaining.value--}}
  while(remaining.value>0){let moved=false;for(const room of rooms){if(remaining.value<=0)break;const id=String(room.id),current=result.get(id)||0,space=(capacities.get(id)||0)-current;if(space>0){result.set(id,current+1);remaining.value--;moved=true}}if(!moved)break}
  return result
}

export function roomingLabel(rooming){
  const m=Math.max(0,Number(rooming?.matrimonial)||0),i=Math.max(0,Number(rooming?.individual)||0),parts=[]
  if(m)parts.push(`${m} matrimonial${m===1?"":"es"}`)
  if(i)parts.push(`${i} individual${i===1?"":"es"}`)
  return parts.join(" + ")||"Sin configurar"
}
export function reservationRoomingRows(item,assignedRooms=[]){
  const details=Array.isArray(item?.habitaciones_detalle)?item.habitaciones_detalle:[]
  const byId=new Map((assignedRooms||[]).map(room=>[String(room.id),room]))
  const taxEnabled=Boolean(item?.impuestos_desglosados),storedNet=Math.max(0,Number(item?.precio_sin_impuestos_nacionales)||Number(item?.subtotal)||0),storedVat=Math.max(0,Number(item?.iva_importe)||0),vatRate=taxEnabled?Math.max(0,Number(item?.iva_porcentaje)||(storedNet>0?storedVat/storedNet*100:0)):0,rateFactor=1+vatRate/100
  return details.filter(Boolean).map((detail,index)=>{
    const room=byId.get(String(detail.habitacion_id||"")),rooming=detail.rooming&&typeof detail.rooming==="object"?detail.rooming:{},netRate=Number(detail.tarifa_noche)||Number(room?.precio)||0
    return{key:String(detail.habitacion_id||index),roomId:detail.habitacion_id||room?.id||null,name:detail.nombre||room?.nombre||`Habitación ${index+1}`,physicalCategory:detail.categoria_asignada||room?.tipo||"Habitación",soldAs:detail.categoria_vendida||"Habitación",guests:Math.max(0,Number(detail.huespedes)||0),matrimonial:Math.max(0,Number(rooming.matrimonial)||0),individual:Math.max(0,Number(rooming.individual)||0),rate:Math.round(netRate*rateFactor*100)/100,configured:rooming.matrimonial!=null||rooming.individual!=null}
  })
}
export function reservationRoomingSummary(item,assignedRooms=[]){
  const rows=reservationRoomingRows(item,assignedRooms),configured=rows.filter(row=>row.configured&&(row.matrimonial>0||row.individual>0))
  if(!configured.length)return"Sin configurar"
  if(configured.length>1)return`${configured.length} habitaciones configuradas`
  return roomingLabel(configured[0])
}

export default function RoomingEditor({draft,setDraft,rooms=[],categories=[],currency="ARS",editableRate=true,focusedRoomId=null,showGuestComposition=false}){
  const selectedKey=idsOf(rooms).join("|")
  const effectiveRooms=rooms
  const bedConfigKey=effectiveRooms.map(room=>`${room.id}:${room.capacidad}:${room.bed_configuration||""}`).join("|")
  const categoryOptions=[...new Set([...(categories||[]).map(clean),...effectiveRooms.map(room=>clean(room.tipo))].filter(Boolean))].sort((a,b)=>a.localeCompare(b,"es"))
  const vatRate=draft?.impuestosDesglosados===false?0:Math.max(0,Number(draft?.ivaPorcentaje)||0),rateFactor=1+vatRate/100,displayRate=value=>Math.round((Number(value)||0)*rateFactor*100)/100,netRate=value=>Math.round(((Number(value)||0)/rateFactor)*100)/100
  useEffect(()=>{
    if(!effectiveRooms.length)return
    setDraft(current=>{
      if(!current)return current
      const ids=idsOf(effectiveRooms),existing=current.roomAssignments||{},requested=Math.max(1,Number(current.guests)||1),preserve=ids.every(id=>existing[id]&&Number.isInteger(Number(existing[id].guests))&&Number(existing[id].guests)>=0&&Number(existing[id].guests)<=roomCapacity(effectiveRooms.find(r=>String(r.id)===id)))&&ids.reduce((sum,id)=>sum+Number(existing[id].guests),0)===requested,distribution=preserve?new Map(ids.map(id=>[id,Number(existing[id].guests)])):distributedGuests(effectiveRooms,requested),next={}
      effectiveRooms.forEach(room=>{
        const id=String(room.id),desired=distribution.get(id)||0,previous=existing[id]
        if(previous){
          const beds=fitBeds(room,desired,previous.matrimonial,previous.individual)
          next[id]={soldAs:clean(previous.soldAs)||clean(room.tipo)||"Habitación",guests:desired,matrimonial:beds.matrimonial,individual:beds.individual,rate:Number(previous.rate??room.precio)||0,manualRate:Boolean(previous.manualRate)}
        }else next[id]=makeAssignment(room,desired)
      })
      const totalRate=ids.reduce((sum,id)=>sum+(Number(next[id].rate)||0),0)
      const sameKeys=Object.keys(existing).length===ids.length&&ids.every(id=>existing[id])
      const sameAssignments=sameKeys&&ids.every(id=>{const a=existing[id],b=next[id];return clean(a.soldAs)===clean(b.soldAs)&&Number(a.guests||0)===Number(b.guests||0)&&Number(a.matrimonial||0)===Number(b.matrimonial||0)&&Number(a.individual||0)===Number(b.individual||0)&&Number(a.rate||0)===Number(b.rate||0)&&Boolean(a.manualRate)===Boolean(b.manualRate)})
      if(sameAssignments&&Number(current.rate||0)===totalRate)return current
      return{...current,roomAssignments:next,rate:totalRate}
    })
  },[selectedKey,bedConfigKey,draft?.guests])

  function update(room,patch){
    const id=String(room.id)
    setDraft(current=>{
      const assignments={...(current.roomAssignments||{})},base=assignments[id]||makeAssignment(room,0),next={...base,...patch},capacity=roomCapacity(room)
      next.soldAs=clean(next.soldAs)||clean(room.tipo)||"Habitación";next.guests=clamp(next.guests,0,capacity);next.rate=Math.max(0,Number(next.rate)||0);if(Object.prototype.hasOwnProperty.call(patch,"rate"))next.manualRate=true
      const beds=chooseRooming(room,next.guests,next);next.matrimonial=beds.matrimonial;next.individual=beds.individual
      assignments[id]=next
      const selected=idsOf(effectiveRooms),totalRate=selected.reduce((sum,key)=>sum+(Number(assignments[key]?.rate)||0),0)
      return{...current,roomAssignments:assignments,rate:totalRate,roomSelectionManual:true}
    })
  }

  if(!effectiveRooms.length)return null
  const assignments=draft.roomAssignments||{},selectedIds=idsOf(effectiveRooms),totalRate=selectedIds.reduce((sum,id)=>sum+(Number(assignments[id]?.rate??effectiveRooms.find(room=>String(room.id)===id)?.precio)||0),0),assignedGuests=selectedIds.reduce((sum,id)=>sum+Math.max(0,Number(assignments[id]?.guests)||0),0),requestedGuests=Math.max(1,Number(draft.guests)||1)
  const shell={marginTop:12,border:"1px solid color-mix(in srgb,var(--line) 78%,transparent)",borderRadius:14,overflow:"hidden",background:"color-mix(in srgb,var(--panelSolid) 86%,transparent)",boxShadow:"inset 0 1px color-mix(in srgb,#fff 48%,transparent),0 10px 26px rgba(28,42,68,.05)"}
  const top={display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,padding:"11px 12px",borderBottom:"1px solid var(--line)",background:"color-mix(in srgb,var(--bg) 38%,var(--panelSolid))"}
  const row={padding:"10px 12px",borderBottom:"1px solid color-mix(in srgb,var(--line) 82%,transparent)"}
  const control={height:36,width:"100%",boxSizing:"border-box",border:"1px solid var(--line)",borderRadius:10,background:"color-mix(in srgb,var(--panelSolid) 88%,transparent)",color:"var(--text)",padding:"0 10px",font:"inherit",fontSize:11,fontWeight:760,outline:"none"}
  const tinyLabel={color:"var(--muted)",fontWeight:700}
  return <section className={v.shell} style={shell} aria-label="Rooming por habitación">
    <header className={v.header} style={top}><div><small style={{display:"block",fontSize:9,fontWeight:900,letterSpacing:".1em",color:"var(--accent)"}}>HABITACIONES SELECCIONADAS</small><b style={{display:"block",marginTop:2,fontSize:12}}>Camas y categoría vendida por habitación</b></div><span style={{fontSize:10,color:assignedGuests===requestedGuests?"var(--muted)":"var(--red)",fontWeight:assignedGuests===requestedGuests?600:850}}>{effectiveRooms.length} habitación{effectiveRooms.length===1?"":"es"} · {assignedGuests}/{requestedGuests} plazas</span></header>
    {effectiveRooms.filter(room=>focusedRoomId==null||String(room.id)===String(focusedRoomId)).map(room=>{const id=String(room.id),assignment=assignments[id]||makeAssignment(room,0),capacity=roomCapacity(room),options=Array.from({length:capacity+1},(_,index)=>index),bedChoices=roomBedOptions(room),bedValue=bedKey(chooseRooming(room,assignment.guests,assignment)),physical=clean(room.tipo)||"Habitación",sold=clean(assignment.soldAs)||physical,different=sold!==physical;return <article key={id} style={row}>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:9,flexWrap:"wrap"}}><span style={{width:20,height:20,display:"grid",placeItems:"center",borderRadius:6,border:"1px solid color-mix(in srgb,#2f8e58 38%,var(--line))",background:"color-mix(in srgb,#36a269 12%,transparent)",color:"#268357",fontSize:11,fontWeight:950}}>✓</span><b style={{fontSize:12}}>Hab. {room.nombre}</b>{showGuestComposition&&<span className={v.cleaningBadge} data-tone={roomCleaningStatus(room).tone}>Ahora: {roomCleaningStatus(room).label}</span>}{room.bed_configuration?<span style={{fontSize:9.5,color:"var(--muted)",fontWeight:700}}>· Configuración: {room.bed_configuration}</span>:null}{different?<span style={{marginLeft:"auto",padding:"4px 7px",borderRadius:999,background:"color-mix(in srgb,var(--accent) 11%,transparent)",color:"var(--accent)",fontSize:9,fontWeight:850}}>Vendida como {sold}</span>:null}</div>
      <div className={v.grid}>
        <label><span style={tinyLabel}>Vendida como</span><select value={sold} onChange={event=>update(room,{soldAs:event.target.value})} style={control}>{categoryOptions.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
        <label><span style={tinyLabel}>Huéspedes</span><select value={assignment.guests} onChange={event=>update(room,{guests:Number(event.target.value)})} style={control}>{options.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
        {showGuestComposition&&draft.minorCount>0&&<label><span style={tinyLabel}>Menores con plaza</span><select value={draft.roomMinors?.[id]??""} onChange={e=>setDraft(d=>({...d,roomMinors:{...(d.roomMinors||{}),[id]:e.target.value}}))} style={control}><option value="">Sin especificar</option>{Array.from({length:Number(assignment.guests||0)+1},(_,i)=><option value={String(i)} key={i}>{i} menor(es) · {Number(assignment.guests||0)-i} adulto(s)</option>)}</select>{draft.roomMinors?.[id]!==undefined&&draft.roomMinors[id]!==""&&Number(draft.roomMinors[id])>Number(assignment.guests||0)&&<small role="alert">Revisá la cantidad de menores.</small>}</label>}<label><span style={tinyLabel}>Armado de camas</span><select aria-label={"Armado de camas en habitación "+room.nombre} value={assignment.guests>0&&bedChoices.length?bedValue:"0:0"} disabled={!assignment.guests||!bedChoices.length} onChange={event=>{const bed=bedChoices.find(b=>bedKey(b)===event.target.value);if(bed)update(room,bed)}} style={control}>{!assignment.guests?<option value="0:0">Sin huéspedes</option>:!bedChoices.length?<option value="0:0">A confirmar con el hotel</option>:bedChoices.map(bed=><option key={bedKey(bed)} value={bedKey(bed)}>{bedLabel(bed)}</option>)}</select></label>
        {showGuestComposition&&draft.roomPlans?.[id]&&!assignment.manualRate?<div><span style={tinyLabel}>{draft.roomPlans[id].name} · por noche</span><b style={{display:"block"}}>{money(displayRate(draft.roomPlans[id].average),currency)}</b><small>{draft.roomPlans[id].occupancy_fee?"Incluye el cargo por ocupación.":"Para negociar elegí la tarifa base."}</small></div>:<label><span style={tinyLabel}>{assignment.manualRate?"Tarifa final negociada":"Base por noche"}</span><input type="number" min="0" value={displayRate(assignment.rate)} disabled={!editableRate} readOnly={!editableRate} onChange={editableRate?event=>update(room,{rate:netRate(event.target.value)}):undefined} title={editableRate?"Precio final promedio por noche. Editar establece una tarifa negociada uniforme":"La tarifa se modifica con la lógica de cambio de habitación / estadía"} style={{...control,opacity:editableRate?1:.68,cursor:editableRate?"text":"not-allowed"}}/>{assignment.manualRate&&showGuestComposition&&<button type="button" onClick={()=>setDraft(d=>({...d,planKey:null,explicitPlans:{},roomAssignments:{...d.roomAssignments,[id]:{...assignment,manualRate:false,rate:Number(room.precio)}}}))}>Volver al calendario</button>}</label>}
      </div>
    </article>})}
    <footer className={v.footer} style={{display:"flex",alignItems:"center",justifyContent:"flex-end",gap:14,padding:"11px 12px",background:"color-mix(in srgb,var(--bg) 34%,var(--panelSolid))"}}><span style={{fontSize:10,fontWeight:850,color:"var(--muted)"}}>Promedio de alojamiento por noche · {currency}</span><b style={{minWidth:110,padding:"8px 11px",border:"1px solid var(--line)",borderRadius:10,background:"var(--panelSolid)",fontSize:12,textAlign:"right"}}>{money(displayRate(showGuestComposition?selectedIds.reduce((n,id)=>n+Number(draft.roomPlans?.[id]?.average??assignments[id]?.rate??0),0):totalRate),currency)}</b></footer>
  </section>
}