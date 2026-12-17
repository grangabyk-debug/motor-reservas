"use client"
import {useCallback,useEffect,useRef,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {Icon} from "../reception/DailyControlBits"
import s from "./receptionCounters.module.css"

const counters=[
  {tab:"vehicles",label:"Vehículos",description:"Vehículos dentro",icon:"vehicle",table:"hotel_vehicles",status:"in"},
  {tab:"luggage",label:"Equipaje",description:"Equipaje guardado",icon:"luggage",table:"hotel_luggage_items",status:"stored"}
]

export default function ReceptionCounters({propertyId,active,onNavigate}){
  const [snapshot,setSnapshot]=useState(null),revision=useRef(0)
  const load=useCallback(async()=>{
    if(!propertyId||!active)return
    const current=++revision.current
    const values=await Promise.all(counters.map(async({table,status})=>{
      try{
        const {count,error}=await supabase.from(table).select("id",{head:true,count:"exact"})
          .eq("property_id",propertyId).eq("status",status)
        return error?null:count
      }catch{return null}
    }))
    if(revision.current===current)setSnapshot({propertyId,values})
  },[propertyId,active])
  useEffect(()=>{
    if(!active||!propertyId)return
    load()
    const channel=supabase.channel("hl-reception-counters-"+propertyId)
    for(const {table} of counters){
      channel.on("postgres_changes",{event:"*",schema:"public",table,filter:"property_id=eq."+propertyId},load)
    }
    channel.subscribe()
    const timer=window.setInterval(load,30000)
    window.addEventListener("focus",load)
    return ()=>{
      revision.current++
      window.clearInterval(timer)
      window.removeEventListener("focus",load)
      supabase.removeChannel(channel)
    }
  },[propertyId,active,load])

  return <div className={s.shortcuts} role="group" aria-label="Control diario">
    {counters.map(({tab,label,description,icon},index)=>{
      const count=snapshot?.propertyId===propertyId?snapshot?.values[index]:null
      const title=description+" · "+(count??"Sin datos")
      return <button type="button" key={tab} title={title} aria-label={title}
        onClick={()=>onNavigate("dailycontrol",{dailyTab:tab,restoreScroll:false})}>
        <Icon kind={icon} size={18}/>
        <span>{label}</span>
        <strong data-active={count>0}>{count??"—"}</strong>
      </button>
    })}
  </div>
}
