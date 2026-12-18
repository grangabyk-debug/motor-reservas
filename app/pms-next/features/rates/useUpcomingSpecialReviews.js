"use client"
import {useCallback,useEffect,useRef,useState} from "react"
import usePmsAutoRefresh from "../../core/usePmsAutoRefresh"
import {argentinaToday} from "./specialDatesModel.mjs"
import {loadUpcomingSpecialReviews} from "./specialDateReviewData"

export default function useUpcomingSpecialReviews(propertyId,enabled){
 const [result,setResult]=useState(null),sequence=useRef(0)
 const load=useCallback(async()=>{
  if(!propertyId||!enabled)return
  const id=++sequence.current
  try{
   const items=await loadUpcomingSpecialReviews(propertyId,argentinaToday())
   if(id===sequence.current)setResult({propertyId,items})
  }catch{if(id===sequence.current)setResult(null)}
 },[propertyId,enabled])
 useEffect(()=>{setResult(null);if(enabled)load();return()=>{sequence.current++}},[enabled,load])
 useEffect(()=>{
  if(!enabled)return
  const refresh=e=>{if(!e.detail?.propertyId||String(e.detail.propertyId)===String(propertyId))load()}
  window.addEventListener("hl:rates-updated",refresh);window.addEventListener("hl:property-settings-updated",refresh)
  return()=>{window.removeEventListener("hl:rates-updated",refresh);window.removeEventListener("hl:property-settings-updated",refresh)}
 },[propertyId,enabled,load])
 usePmsAutoRefresh(enabled?propertyId:null,load,["hotel_rate_calendar","habitaciones","property_settings"])
 return enabled&&result?.propertyId===propertyId?result.items:null
}
