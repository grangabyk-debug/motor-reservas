"use client"
import{useEffect,useRef}from"react"
import PlanningRoomHousekeeping from"./PlanningRoomHousekeeping"
import PlanningCleaningCondition from"./PlanningCleaningCondition"
import{planningRoomPanelState}from"./planningInventoryModel.mjs"
import c from"./planningCanvas.module.css"

export default function PlanningRoomPanel({propertyId,room,today,days,inventory,housekeeping,onClose,onNewReservation,onHousekeeping}){
 const closeRef=useRef(null)
 const summary=planningRoomPanelState(room,days,today,inventory)
 useEffect(()=>{closeRef.current?.focus({preventScroll:true})},[])
 return <aside className={c.roomPanel} aria-label={`Información de habitación ${room.nombre}`} onKeyDown={event=>{if(event.key==="Escape"){event.stopPropagation();onClose()}}}>
  <header><div><small>HABITACIÓN</small><h2>{room.nombre}</h2><p>{room.tipo||"Sin categoría"} · {room.floor_name||"Sin piso"}</p></div><button type="button" ref={closeRef} onClick={()=>onClose()} aria-label="Cerrar información de habitación">×</button></header>
  <div className={c.roomPanelBody}>
   <div className={c.roomPanelFacts}><div><small>Capacidad</small><b>{Number(room.capacidad)>0?`${room.capacidad} plazas`:"Sin configurar"}</b></div><div><small>Zona de limpieza</small><b>{room.housekeeping_zone||"Sin asignar"}</b></div></div>
   <section><small>Condición de limpieza</small><b>{housekeeping?<><i style={{background:housekeeping.color}} aria-hidden="true"/>{housekeeping.label}</>:summary.outOfService?"No disponible por condición operativa":"Sin estado de limpieza registrado"}</b>{onHousekeeping&&!summary.outOfService?<PlanningCleaningCondition propertyId={propertyId} room={room}/>:null}</section>
   <section><small>Inventario para hoy · {today.split("-").reverse().join("/")}</small><b>{summary.label}</b><p>La disponibilidad de una noche no equivale al estado de check-in del huésped.</p></section>
   <section><small>Gestión de limpieza</small><p>Consultá las tareas, asignaciones e historial en Housekeeping.</p>{onHousekeeping?<><PlanningRoomHousekeeping key={propertyId+":"+room.id} propertyId={propertyId} roomId={room.id}/><button type="button" onClick={onHousekeeping}>Abrir Housekeeping de esta habitación ↗</button></>:<p>Tu rol no dispone de acceso a Housekeeping.</p>}</section>
  </div>
  <footer><button type="button" disabled={!summary.canReserve} onClick={onNewReservation}>+ Nueva reserva para hoy</button>{!summary.canReserve?<small>Elegí otra fecha desde el calendario.</small>:null}</footer>
 </aside>
}
