"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{firstCut,groupNights}from"./planningStayModel.mjs"

export default function usePlanningGroupInventory(propertyId,days,today){
 const start=days[0],end=firstCut(days.at(-1)),key=[propertyId,start,end,today].join(":")
 const [result,setResult]=useState(null),[revision,setRevision]=useState(0)
 useEffect(()=>{
  if(!propertyId)return
  let live=true,request=0
  async function load(){
   const current=++request
   try{
    const blocks=[]
    for(let offset=0;;offset+=500){
     const {data,error}=await supabase.from("hotel_group_inventory_blocks").select("id,quantity,status,release_date,arrival_date,departure_date,hotel_groups!inner(status,property_id)").eq("property_id",propertyId).eq("hotel_groups.property_id",propertyId).in("status",["firm","tentative"]).lt("arrival_date",end).gt("departure_date",start).order("id").range(offset,offset+499)
     if(error)throw error
     blocks.push(...data)
     if(data.length<500)break
    }
    if(live&&current===request)setResult({key,counts:groupNights(blocks,days,today)})
   }catch{if(live&&current===request)setResult({key,counts:{},failed:true})}
  }
  load()
  const channel=supabase.channel("hl-planning-groups-"+propertyId)
  for(const table of ["hotel_group_inventory_blocks","hotel_groups"])channel.on("postgres_changes",{event:"*",schema:"public",table,filter:"property_id=eq."+propertyId},load)
  channel.subscribe()
  window.addEventListener("focus",load)
  return()=>{live=false;window.removeEventListener("focus",load);supabase.removeChannel(channel)}
 },[propertyId,key,revision,start,end,today])
 return{...(propertyId&&result?.key===key?result:{counts:{}}),refresh:()=>setRevision(n=>n+1)}
}
