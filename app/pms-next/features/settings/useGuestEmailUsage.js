"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
export default function useGuestEmailUsage(propertyId){
 const [state,setState]=useState({propertyId:null,quota:null,error:false})
 useEffect(()=>{let live=true,pending=false;async function load(){if(pending||!propertyId)return;pending=true;try{const{data}=await supabase.auth.getSession();const r=await fetch("/api/hotel/email-quota?property="+encodeURIComponent(propertyId),{headers:{Authorization:"Bearer "+(data.session?.access_token||"")},cache:"no-store"});const j=await r.json();if(!r.ok)throw Error("quota");if(live)setState({propertyId,quota:j,error:false})}catch{if(live)setState({propertyId,quota:null,error:true})}finally{pending=false}}load();const timer=setInterval(load,60000);return()=>{live=false;clearInterval(timer)}},[propertyId])
 return state.propertyId===propertyId?state:{quota:null,error:false}
}
