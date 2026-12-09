"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{useHotelPhotoUrl}from"../../core/hotelPhoto"
export default function DashboardHotelPhoto({propertyId,name}){
 const[state,setState]=useState({id:null,path:null})
 useEffect(()=>{let live=true,revision=0
 const load=async()=>{const n=++revision;const{data,error}=await supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle();if(live&&n===revision&&!error)setState({id:propertyId,path:data?.settings?.branding?.hotel_photo_path||null})}
 const update=e=>{if(e.detail?.propertyId===propertyId)load()}
 if(propertyId)load()
 window.addEventListener("hl:property-settings-updated",update);window.addEventListener("focus",load)
 return()=>{live=false;window.removeEventListener("hl:property-settings-updated",update);window.removeEventListener("focus",load)}
 },[propertyId])
 const photo=useHotelPhotoUrl(propertyId,state.id===propertyId?state.path:null)
 if(!photo.url)return null
 return <img src={photo.url} alt={"Foto de "+(name||"alojamiento")} style={{width:44,height:34,objectFit:"cover",borderRadius:6,flex:"0 0 44px",marginLeft:4}}/>
}
