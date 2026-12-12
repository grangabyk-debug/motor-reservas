"use client"
import{SaveChanges,usePendingChanges,useDraftChanges,confirmLeave,confirmDiscard}from"../../core/SaveChanges"
import{changed}from"../../core/editState.mjs"

import{useEffect,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{normalizeTaxSettings}from"../../core/priceTax"
import RoomPriceField from "./RoomPriceField"
import BedConfigurationField from "./BedConfigurationField"
import{ROOM_PALETTE,roomMoney}from"./roomAdminShared"
import{RoomField,RoomSection,RoomToggleCard}from"./RoomAdminControls"
import s from"./propertyRooms.module.css"
import{roomIssues}from"../../core/setupRequirements.mjs"

const median=values=>{const sorted=(values||[]).map(Number).filter(value=>Number.isFinite(value)&&value>0).sort((a,b)=>a-b);if(!sorted.length)return 0;const middle=Math.floor(sorted.length/2);return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2}
const todayKey=()=>{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()),get=type=>parts.find(part=>part.type===type)?.value||"";return`${get("year")}-${get("month")}-${get("day")}`}

export default function RoomAdminRoomDrawer({form,setForm,types,floors,access,canManage,saving,currency,taxes,onClose,onSave,onDelete}){
  const guard=useDraftChanges("settings",form,form,{enabled:canManage,newRecord:!form.id});const close=()=>{if(!saving)guard.close(onClose)};
  const patch=values=>setForm(current=>({...current,...values})),selectedType=types.find(type=>type.id===form.room_type_id)
  const[priceSuggestion,setPriceSuggestion]=useState(null),taxConfig=normalizeTaxSettings(taxes),priceTouched=useRef(false)

  useEffect(()=>{
    if(form.id||!form.room_type_id){setPriceSuggestion(null);return}
    let cancelled=false
    const typeId=form.room_type_id,type=types.find(item=>String(item.id)===String(typeId))
    priceTouched.current=false
    setPriceSuggestion({loading:true,value:0,source:""})
    ;(async()=>{
      const roomRes=await supabase.from("habitaciones").select("id,precio").eq("room_type_id",typeId).eq("activa",true).limit(80)
      if(roomRes.error)throw roomRes.error
      const siblings=roomRes.data||[],ids=siblings.map(room=>Number(room.id)).filter(Number.isFinite)
      let values=[],source=""
      if(ids.length){
        const rateRes=await supabase.from("hotel_rate_calendar").select("price").in("habitacion_id",ids).eq("stay_date",todayKey())
        if(!rateRes.error){values=(rateRes.data||[]).map(row=>Number(row.price)).filter(value=>Number.isFinite(value)&&value>0);if(values.length)source="tarifa vigente de otras habitaciones del mismo tipo"}
      }
      if(!values.length){values=siblings.map(room=>Number(room.precio)).filter(value=>Number.isFinite(value)&&value>0);if(values.length)source="precio base de otras habitaciones del mismo tipo"}
      if(!values.length&&Number(type?.base_price)>0){values=[Number(type.base_price)];source="precio base del tipo de habitación"}
      const value=Math.round(median(values)*1e6)/1e6
      if(cancelled)return
      setPriceSuggestion(value>0?{loading:false,value,source}:{loading:false,value:0,source:""})
      if(value>0&&!priceTouched.current)setForm(current=>current&&!current.id&&String(current.room_type_id)===String(typeId)?{...current,precio:value}:current)
    })().catch(()=>{if(!cancelled)setPriceSuggestion({loading:false,value:0,source:""})})
    return()=>{cancelled=true}
  },[form.id,form.room_type_id,setForm,types])

  function chooseType(id){const type=types.find(item=>item.id===id);priceTouched.current=false;patch({room_type_id:id,capacidad:type?.capacity||form.capacidad})}
  
  const issues=roomIssues(form,selectedType?.active?selectedType.name:form.id&&!form.room_type_id?form.tipo:null);
  return <div className={s.backdrop} onMouseDown={e=>e.target===e.currentTarget&&close()}><aside className={s.drawer} role="dialog" aria-modal="true" aria-label="Habitación" onMouseDown={e=>e.stopPropagation()}><header className={s.drawerHead}><div><small>HABITACIÓN</small><h2>{form.id?`Editar ${form.nombre}`:"Nueva habitación"}</h2><p>{form.id?"Los cambios impactan en Planning y disponibilidad al guardar.":"Se crea conectada al inventario real del hotel."}</p></div><button type="button" className={s.close} aria-label="Cerrar" onClick={close}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><div className={s.drawerBody}>
    <RoomSection title="Identidad" subtitle="Cómo se identifica y agrupa dentro del hotel."><div className={s.formGrid}><RoomField label="Nombre / número *"><input required value={form.nombre||""} onChange={e=>patch({nombre:e.target.value})} autoFocus/></RoomField><RoomField label={form.activa!==false?"Tipo de habitación *":"Tipo de habitación"}><select required={form.activa!==false} value={form.room_type_id||""} onChange={e=>chooseType(e.target.value)}><option value="">{form.id&&form.tipo&&!form.room_type_id?form.tipo+" (categoría existente)":"Elegí un tipo"}</option>{types.map(type=><option key={type.id} value={type.id}>{type.name}{!type.active?" · inactivo":""}</option>)}</select></RoomField><RoomField label="Piso"><select value={form.floor_id||""} onChange={e=>patch({floor_id:e.target.value})}><option value="">Sin piso</option>{floors.filter(f=>f.active!==false).map(floor=><option key={floor.id} value={floor.id}>{floor.name}</option>)}</select></RoomField><RoomField label="Zona housekeeping"><input value={form.housekeeping_zone||""} onChange={e=>patch({housekeeping_zone:e.target.value})} placeholder="Ej. Ala norte"/></RoomField><RoomField label="Orden"><input type="number" value={form.sort_order||0} onChange={e=>patch({sort_order:e.target.value})}/></RoomField><div className={s.colorField}><span>Color de habitación <em>opcional</em></span><div className={s.colors}><button type="button" className={!form.color?s.colorSelected:""} onClick={()=>patch({color:""})}>Auto</button>{ROOM_PALETTE.map(color=><button type="button" key={color} aria-label={color} className={form.color===color?s.colorSelected:""} style={{"--pick":color}} onClick={()=>patch({color})}/>)}</div><small>Sin color propio usa {selectedType?.name?`el color de ${selectedType.name}`:"el color neutro"}.</small></div></div></RoomSection>
    <RoomSection title="Capacidad y venta" subtitle="Operación y disponibilidad comercial."><div className={s.formGrid}><div className={s.saleStatus}><RoomField label="Capacidad *"><input required type="number" min="1" max="30" value={form.capacidad??""} onChange={e=>patch({capacidad:e.target.value})}/></RoomField><BedConfigurationField value={form.bed_configuration} capacity={form.capacidad} inherited={selectedType?.bed_configuration} disabled={!canManage||saving} onChange={value=>patch({bed_configuration:value})}/><RoomToggleCard title="Habitación activa" text="Disponible en Planning." checked={form.activa!==false} disabled={!canManage||saving} onChange={value=>patch({activa:value,online_bookable:value?form.online_bookable:false})}/><RoomToggleCard title="Venta online" text="Permite ofrecer esta unidad en el motor de reservas cuando esté publicado." checked={form.activa!==false&&Boolean(form.online_bookable)} disabled={!canManage||saving||form.activa===false} onChange={value=>patch({online_bookable:value})}/></div><RoomPriceField net={form.precio} taxes={taxConfig} currency={currency} required={form.activa!==false} disabled={!canManage||saving||!!form.id} onChange={value=>{priceTouched.current=true;patch({precio:value})}} note={form.id?"Referencia inicial. Para modificarla, usá Tarifas y disponibilidad → Tarifas base.":!form.id&&priceSuggestion?.loading?"Buscando tarifa sugerida…":!form.id&&priceSuggestion?.value>0&&!priceTouched.current?"Sugerencia según "+priceSuggestion.source+".":""}/></div></RoomSection>
    {selectedType&&<RoomSection title="Servicios de la categoría" subtitle="Se administran en Tipos de habitación, sin asignaciones individuales automáticas.">{Array.isArray(selectedType.amenities)&&selectedType.amenities.length?<div className={s.amenityOptions}>{selectedType.amenities.map((item,index)=><span className={s.amenityReadOnly} key={index}>{item}</span>)}</div>:<p className={s.fieldNote}>No hay servicios registrados para esta categoría.</p>}</RoomSection>}
    <RoomSection title="Operación" subtitle="Notas internas para el equipo."><RoomField label="Notas internas"><textarea rows="4" value={form.descripcion||""} onChange={e=>patch({descripcion:e.target.value})} placeholder="Características u observaciones de esta habitación."/></RoomField></RoomSection>
  <p style={{fontSize:12,color:"var(--muted)",margin:"12px 0"}}>* Campos obligatorios.{issues.length?" Completá: "+issues.join(", ")+".":""}</p></div><footer className={s.drawerFooter}>{onDelete&&canManage?<button className={s.deleteButton} onClick={onDelete}>Eliminar</button>:<span/>}<div><button onClick={close}>Cancelar</button><SaveChanges className={s.primary} dirty={guard.dirty} busy={saving} disabled={!canManage||issues.length>0} onClick={onSave}/></div></footer></aside></div>
}
