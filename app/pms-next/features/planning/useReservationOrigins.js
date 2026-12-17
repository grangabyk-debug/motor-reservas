"use client"
import{useCallback,useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{reservationOrigins}from"../../core/reservationOrigins.mjs"
import{validateInventorySets}from"../../core/inventorySets.mjs"
export default function useReservationOrigins(propertyId){
 const[state,setState]=useState({id:null,status:"loading",origins:[],country:""}),[revision,setRevision]=useState(0)
 const retry=useCallback(()=>setRevision(n=>n+1),[])
 useEffect(()=>{
  let live=true,request=0
  const read=async()=>{const ticket=++request;try{
    if(!propertyId)throw Error("No se pudo identificar el alojamiento.")
    const{data,error}=await supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle()
    if(error)throw error
    const settings=data?.settings||{},origins=reservationOrigins(settings.reservation_sources)
    let sets=[];try{sets=validateInventorySets(settings.inventory_sets)}catch{};if(live&&ticket===request)setState({id:propertyId,status:"ready",origins,sets,country:String(settings.preferences?.default_guest_country||"").trim().slice(0,80)})
   }catch{if(live&&ticket===request)setState({id:propertyId,status:"error",origins:[],country:""})}}
  const refresh=event=>{if(!event.detail?.propertyId||event.detail.propertyId===propertyId)read()}
  read();window.addEventListener("focus",refresh);window.addEventListener("hl:property-settings-updated",refresh)
  return()=>{live=false;window.removeEventListener("focus",refresh);window.removeEventListener("hl:property-settings-updated",refresh)}
 },[propertyId,revision])
 return{...(state.id===propertyId?state:{status:"loading",origins:[],country:""}),retry}
}
