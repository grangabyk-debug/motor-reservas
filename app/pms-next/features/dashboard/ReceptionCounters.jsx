"use client"
import {useCallback,useEffect,useRef,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {Icon} from "../reception/DailyControlBits"
import s from "./receptionCounters.module.css"
const kinds=[["visitors","Visitantes dentro","visitor"],["vehicles","Vehículos dentro","vehicle"],["luggage","Equipajes guardados","luggage"]]
export default function ReceptionCounters({propertyId,active,onNavigate}){
 const [snapshot,setSnapshot]=useState(null),revision=useRef(0)
 const load=useCallback(async()=>{
   if(!propertyId||!active)return;const current=++revision.current
   try{const results=await Promise.all([
     supabase.from("hotel_visitors").select("id",{head:true,count:"exact"}).eq("property_id",propertyId).is("exited_at",null),
     supabase.from("hotel_vehicles").select("id",{head:true,count:"exact"}).eq("property_id",propertyId).eq("status","in"),
     supabase.from("hotel_luggage_items").select("id",{head:true,count:"exact"}).eq("property_id",propertyId).eq("status","stored")
   ]);if(revision.current===current)setSnapshot({propertyId,values:results.map(r=>r.error||r.count==null?null:r.count)})}catch{if(revision.current===current)setSnapshot({propertyId,values:[null,null,null]})}
 },[propertyId,active])
 useEffect(()=>{if(!active||!propertyId)return;load();const channel=supabase.channel("hl-reception-counters-"+propertyId);for(const table of ["hotel_visitors","hotel_vehicles","hotel_luggage_items"])channel.on("postgres_changes",{event:"*",schema:"public",table,filter:"property_id=eq."+propertyId},load);channel.subscribe();const timer=window.setInterval(load,30000);window.addEventListener("focus",load);return()=>{revision.current++;window.clearInterval(timer);window.removeEventListener("focus",load);supabase.removeChannel(channel)}},[propertyId,active,load])
 return <section className={s.strip} aria-label="Registro de recepción"><span className={s.title}>Recepción</span>{kinds.map(([tab,label,icon],i)=><button type="button" key={tab} onClick={()=>onNavigate("dailycontrol",{dailyTab:tab,restoreScroll:false})}><Icon kind={icon} size={17}/><span>{label}</span><strong>{snapshot?.propertyId===propertyId?snapshot.values[i]??"—":"—"}</strong><span aria-hidden="true">›</span></button>)}</section>
}
