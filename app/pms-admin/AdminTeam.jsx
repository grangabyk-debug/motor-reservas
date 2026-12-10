"use client"
import{createContext,useContext,useEffect,useState}from"react"
import{supabase}from"../../lib/supabase"
const Team=createContext({members:[],current_user_id:null})
export function AdminTeamProvider({children}){
 const[data,setData]=useState({members:[],current_user_id:null})
 useEffect(()=>{let alive=true;async function load(){const{data,error}=await supabase.rpc("hl_admin_team");if(alive&&!error&&data)setData(data)}load();return()=>{alive=false}},[])
 return <Team.Provider value={data}>{children}</Team.Provider>
}
export function useAdminTeam(){return useContext(Team)}
export function AdminSignature({id,prefix="",fallback="Sin firma registrada"}){
 const{members}=useAdminTeam(),member=members.find(m=>m.id===id)
 return <span className="hl-admin-signature" data-color={member?.color||"neutral"}>{prefix&&<span>{prefix} </span>}{member?.name||fallback}</span>
}
export function AdminIdentity(){const{current_user_id}=useAdminTeam();return current_user_id?<AdminSignature id={current_user_id}/>:null}
export const auditLabel=action=>({property_control_updated:"Control de cuenta actualizado",subscription_updated:"Suscripción y módulos actualizados",module_overrides_cleared:"Módulos restablecidos",client_onboarded:"Cliente creado",client_note_added:"Nota agregada",client_task_added:"Tarea creada",client_task_completed:"Tarea completada",client_task_reopened:"Tarea reabierta",template_created:"Plantilla creada",template_updated:"Plantilla editada",template_deleted:"Plantilla eliminada",commercial_request_updated:"Solicitud comercial actualizada",support_reply_sent:"Respuesta de soporte enviada",support_status_updated:"Estado de soporte actualizado",feedback_updated:"Propuesta actualizada"}[action]||action)
