"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import RoomCoordinationPanel from"../housekeeping/RoomCoordinationPanel"
import{HK_STATUS,HK_TYPE,PRIORITY,dateTime}from"../housekeeping/housekeepingStatus.mjs"

export default function PlanningRoomHousekeeping({propertyId,roomId}){
 const[state,setState]=useState({loading:true,error:false,tasks:[]})
 useEffect(()=>{let active=true,revision=0;
 async function load(){const request=++revision;setState(current=>({...current,loading:true,error:false}));try{const{data,error}=await supabase.from("hotel_housekeeping_tasks").select("id,task_type,status,priority,scheduled_for,assigned_to").eq("property_id",propertyId).eq("room_id",roomId).in("status",["scheduled","assigned","in_progress","inspection","blocked"]).order("scheduled_for",{ascending:true,nullsFirst:false}).limit(6);if(error)throw error;if(active&&request===revision)setState({loading:false,error:false,tasks:data||[]})}catch{if(active&&request===revision)setState({loading:false,error:true,tasks:[]})}}
 if(propertyId&&roomId)load();else setState({loading:false,error:true,tasks:[]})
 const refresh=()=>load();window.addEventListener("focus",refresh);window.addEventListener("hl:pms-room-status-updated",refresh);return()=>{active=false;window.removeEventListener("focus",refresh);window.removeEventListener("hl:pms-room-status-updated",refresh)}
 },[propertyId,roomId])
 return <div aria-live="polite"><RoomCoordinationPanel propertyId={propertyId} roomId={roomId}/>{state.loading?<p>Consultando tareas…</p>:state.error?<p>No se pudieron consultar las tareas. Revisalas desde Housekeeping.</p>:!state.tasks.length?<p>No se encontraron tareas activas.</p>:<><p>Tareas activas próximas{state.tasks.length>5?" (primeras cinco)":""}</p>{state.tasks.slice(0,5).map(task=><div key={task.id} style={{padding:"7px 0",borderTop:"1px solid var(--line)"}}><b>{HK_TYPE[task.task_type]||"Tarea"} · {HK_STATUS[task.status]||"Estado sin clasificar"}</b><p>{PRIORITY[task.priority]||"Prioridad sin informar"} · {task.assigned_to?"Con responsable":"Sin responsable"}{task.scheduled_for?" · "+dateTime(task.scheduled_for):""}</p></div>)}</>}</div>
}
