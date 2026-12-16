"use client"
import{useCallback,useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import usePmsAutoRefresh from"../../core/usePmsAutoRefresh"
import{projectGuestProfiles}from"./guestDirectoryModel.mjs"

const profileFields="id,full_name,email,phone,document_type,document_number,birth_date,nationality,language,address,city,province,country,postal_code,occupation,travel_reason,preferences,tags,vip_level,status,custom_status_id,notes,last_stay_at,created_at,updated_at,merged_into_id"
const todayKey=timeZone=>{try{return new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())}catch{return new Date().toLocaleDateString("en-CA")}}
async function allRows(makeQuery){
 const rows=[];for(let offset=0;;offset+=500){const{data,error}=await makeQuery().order("id").range(offset,offset+499);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<500)return rows}
}
function canonicalKey(draft){
 const email=draft.email?.trim().toLowerCase();if(email)return "email:"+email
 const document=draft.document_number?.trim().toLowerCase();if(document)return "doc:"+document
 const phone=draft.phone?.replace(/\D/g,"");if(phone)return "phone:"+phone
 return "manual:"+crypto.randomUUID()
}
export default function useGuestsData(propertyId,timeZone){
 const [snapshot,setSnapshot]=useState({profiles:[],reservations:[],participants:[],statuses:[]}),[loading,setLoading]=useState(true),[error,setError]=useState("")
 const seq=useRef(0),mutating=useRef(false)
 const load=useCallback(async()=>{
  if(!propertyId||mutating.current)return
  const request=++seq.current;setLoading(true);setError("")
  try{
   const [profiles,reservations,participants,rooms,statuses]=await Promise.all([
    allRows(()=>supabase.from("hotel_guest_profiles").select(profileFields).eq("property_id",propertyId)),
    allRows(()=>supabase.from("reservas").select("id,numero_reserva,guest_profile_id,fecha_entrada,fecha_salida,checkout_real_at,estado,no_show,precio_total,moneda,canal_reserva,codigo_canal,habitacion_id,habitaciones_detalle,created_at,tarifa_noche,notas").eq("property_id",propertyId)),
    allRows(()=>supabase.from("hotel_reservation_guests").select("id,reservation_id,guest_profile_id").eq("property_id",propertyId).not("guest_profile_id","is",null)),
    allRows(()=>supabase.from("habitaciones").select("id,nombre,tipo").eq("property_id",propertyId)),
    allRows(()=>supabase.from("hotel_guest_statuses").select("id,name,description,active,updated_at").eq("property_id",propertyId))
   ])
   if(request!==seq.current)return
   const roomMap=new Map(rooms.map(r=>[String(r.id),r]))
   const withRooms=reservations.map(r=>({...r,roomLabel:(Array.isArray(r.habitaciones_detalle)?r.habitaciones_detalle.map(x=>x.nombre||roomMap.get(String(x.habitacion_id))?.nombre).filter(Boolean).join(", "):"")||roomMap.get(String(r.habitacion_id))?.nombre||"Sin asignar"}))
   setSnapshot({profiles,reservations:withRooms,participants,statuses})
  }catch(err){if(request===seq.current)setError(err?.message||"No se pudo cargar el directorio.")}
  finally{if(request===seq.current)setLoading(false)}
 },[propertyId])
 useEffect(()=>{load();return()=>{seq.current++}},[load])
 usePmsAutoRefresh(propertyId,load,["reservas","hotel_guest_profiles","hotel_reservation_guests","habitaciones","hotel_guest_statuses"])
 const guests=useMemo(()=>projectGuestProfiles(snapshot.profiles,snapshot.reservations,snapshot.participants,todayKey(timeZone)),[snapshot,timeZone])
 const mutate=useCallback(async(fn)=>{
  if(mutating.current)throw Error("Hay una operación de huésped en curso.")
  mutating.current=true;seq.current++;setLoading(false)
  try{return await fn()}finally{mutating.current=false}
 },[])
 const createGuest=useCallback(draft=>mutate(async()=>{
  const payload={...draft,property_id:propertyId,canonical_key:canonicalKey(draft),preferences:draft.preferences||{},tags:draft.tags||[],vip_level:draft.vip_level||"standard",status:draft.status||"active"}
  const{data,error}=await supabase.from("hotel_guest_profiles").insert(payload).select(profileFields).single();if(error)throw error
  setSnapshot(v=>({...v,profiles:[data,...v.profiles]}));return data
 }),[propertyId,mutate])
 const updateGuest=useCallback((id,patch,expected)=>mutate(async()=>{
  if(!expected)throw Error("Volvé a cargar la ficha antes de guardar.")
  const{data,error}=await supabase.from("hotel_guest_profiles").update({...patch,updated_at:new Date().toISOString()}).eq("property_id",propertyId).eq("id",id).eq("updated_at",expected).is("merged_into_id",null).select(profileFields).maybeSingle()
  if(error)throw error;if(!data)throw Error("El perfil cambió mientras editabas. Recargá y revisá los datos.")
  setSnapshot(v=>({...v,profiles:v.profiles.map(p=>p.id===id?data:p)}));return data
 }),[propertyId,mutate])
 const saveStatus=useCallback((draft,existing)=>mutate(async()=>{
  const payload={name:draft.name.trim(),description:draft.description.trim(),active:!!draft.active}
  if(!payload.name)throw Error("Ingresá un nombre.")
  let req=existing?supabase.from("hotel_guest_statuses").update(payload).eq("property_id",propertyId).eq("id",existing.id).eq("updated_at",existing.updated_at):supabase.from("hotel_guest_statuses").insert({...payload,property_id:propertyId})
  const {data,error}=await req.select("id,name,description,active,updated_at").maybeSingle()
  if(error)throw error;if(!data)throw Error("El estado cambió. Actualizá y volvé a intentar.")
  setSnapshot(v=>({...v,statuses:existing?v.statuses.map(s=>s.id===data.id?data:s):[...v.statuses,data]}));return data
 }),[propertyId,mutate])
 const mergeGuests=useCallback(async(primary,duplicate)=>{
  let result
  await mutate(async()=>{const {data,error}=await supabase.rpc("hl_merge_guest_profiles_reviewed",{p_property_id:propertyId,p_primary_id:primary.id,p_duplicate_id:duplicate.id,p_primary_version:primary.updated_at,p_duplicate_version:duplicate.updated_at});if(error)throw error;result=data})
  await load();return result
 },[propertyId,mutate,load])
 return{guests,statuses:snapshot.statuses,loading,error,setError,load,createGuest,updateGuest,saveStatus,mergeGuests}
}
