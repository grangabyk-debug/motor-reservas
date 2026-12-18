import {unpackSetupCalendar} from "./setupCalendar.mjs"
import{supabase}from"../../../../lib/supabase"
import{allRateRows}from"../rates/rateWorkspaceData"
import{dateWindow}from"../rates/rateMatrixModel.mjs"
import{rateSetupDays,rateCoverage}from"../rates/commercialCalendar.mjs"
import{setupConfirmationPatch}from"../../core/setupRequirements.mjs"
const localDate=tz=>{try{return new Intl.DateTimeFormat("sv-SE",{timeZone:tz||"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())}catch{return new Date().toISOString().slice(0,10)}}
export async function readSetupData(propertyId,{onBasics,signal=AbortSignal.timeout(15000)}={}){
 if(!propertyId)throw Error("Propiedad no seleccionada.")
 const [rooms,settings,members,identity,types]=await Promise.all([allRateRows(()=>supabase.from("habitaciones").select("id,nombre,tipo,room_type_id,precio,capacidad,activa,online_bookable").eq("property_id",propertyId).abortSignal(signal)),supabase.from("property_settings").select("settings").eq("property_id",propertyId).abortSignal(signal).maybeSingle(),supabase.from("property_members").select("user_id,role").eq("property_id",propertyId).abortSignal(signal),supabase.from("properties").select("id,name,city").eq("id",propertyId).abortSignal(signal).maybeSingle(),allRateRows(()=>supabase.from("hotel_room_types").select("id,name,capacity,base_price,active").eq("property_id",propertyId).abortSignal(signal))]);for(const r of[settings,members,identity])if(r.error)throw r.error;const saved=settings.data?.settings||{},days=dateWindow(localDate(saved?.preferences?.timezone),rateSetupDays)
 const basics={propertyId,rooms,types,settings:saved,members:members.data||[],identity:identity.data,days}
 let calendar={rates:[],revisions:[]}
 if(rooms.some(r=>r.activa===true)&&days.length){
   onBasics?.(basics)
   const {data,error}=await supabase.rpc("hl_setup_calendar",{p_property:propertyId,p_start:days[0]}).abortSignal(signal)
   if(error)throw error
   calendar=unpackSetupCalendar(data,days)
 }
 return {...basics,...calendar,coverage:rateCoverage(rooms,days,calendar.rates)}
}

export async function confirmSetupTeam(propertyId){if(!propertyId)throw Error("Propiedad no seleccionada.");const{data:auth,error}=await supabase.auth.getUser();if(error||!auth?.user?.id)throw Error("Volvé a iniciar sesión.");const [members,settings]=await Promise.all([supabase.from("property_members").select("user_id,role").eq("property_id",propertyId),supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle()]);if(members.error||settings.error)throw members.error||settings.error;if(!(members.data||[]).some(m=>m.role==="owner"))throw Error("Falta un propietario.");if(!(members.data||[]).some(m=>m.user_id===auth.user.id&&["owner","manager"].includes(m.role)))throw Error("Sólo propietario o gerencia pueden confirmar el equipo.");const current=settings.data?.settings||{},next={...current,...setupConfirmationPatch(current,"team")};const written=await supabase.from("property_settings").upsert({property_id:propertyId,settings:next,updated_at:new Date().toISOString(),updated_by:auth.user.id},{onConflict:"property_id"}).select("settings").single();if(written.error||written.data?.settings?.setup_confirmations?.team!==true)throw written.error||Error("No se pudo confirmar el equipo.");window.dispatchEvent(new CustomEvent("hl:property-settings-updated",{detail:{propertyId}}));}
export async function readSetupSessionId(){try{const{data}=await supabase.auth.getSession();const token=data?.session?.access_token;if(!token)return "";const encoded=token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");const decoded=JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length/4)*4,"=")));return typeof decoded.session_id==="string"?decoded.session_id:""}catch{return ""}}
