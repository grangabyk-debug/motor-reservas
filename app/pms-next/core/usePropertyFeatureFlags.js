"use client"

import{useCallback,useEffect,useState}from"react"
import{supabase}from"../../../lib/supabase"
import{FEATURE_DEFAULTS,resolveFeatureFlags}from"./featureFlags"

const SAFE_FLAGS={...FEATURE_DEFAULTS}
const EMPTY_SETTINGS={}

export default function usePropertyFeatureFlags(propertyId){
  const[flags,setFlags]=useState({...FEATURE_DEFAULTS})
  const[settings,setSettings]=useState({})
  const[commercial,setCommercial]=useState(null)
  const[status,setStatus]=useState("loading")
  const[resolvedPropertyId,setResolvedPropertyId]=useState(null)

  const apply=useCallback((value,snapshot,loadedPropertyId)=>{
    const next=value||{}
    const modules=snapshot?.resolved_modules&&typeof snapshot.resolved_modules==="object"?snapshot.resolved_modules:null
    setSettings(next)
    setCommercial(snapshot||null)
    setFlags({...resolveFeatureFlags(next),__modules:modules,__subscription:snapshot?.subscription||null})
    setResolvedPropertyId(loadedPropertyId)
    setStatus("ready")
  },[])

  useEffect(()=>{
    let cancelled=false,sequence=0
    async function load(){
      const current=++sequence
      if(!propertyId){setFlags({...FEATURE_DEFAULTS});setSettings({});setCommercial(null);setResolvedPropertyId(null);setStatus("idle");return}
      setStatus("loading")
      const[settingsResult,commercialResult]=await Promise.all([
        supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle(),
        supabase.rpc("hl_property_subscription_snapshot",{p_property_id:propertyId})
      ])
      if(cancelled||current!==sequence)return
      if(settingsResult.error){setFlags({...FEATURE_DEFAULTS});setSettings({});setCommercial(null);setResolvedPropertyId(propertyId);setStatus("error");return}
      const snapshot=commercialResult.error||commercialResult.data?.error?null:commercialResult.data
      apply(settingsResult.data?.settings||{},snapshot,propertyId)
    }
    const refresh=()=>load()
    const onVisibility=()=>{if(document.visibilityState==="visible")load()}
    load()
    window.addEventListener("hl:property-settings-updated",refresh)
    window.addEventListener("hl:subscription-updated",refresh)
    window.addEventListener("focus",refresh)
    document.addEventListener("visibilitychange",onVisibility)
    return()=>{cancelled=true;window.removeEventListener("hl:property-settings-updated",refresh);window.removeEventListener("hl:subscription-updated",refresh);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",onVisibility)}
  },[propertyId,apply])

  // Never reuse another hotel’s commercial permissions while the new snapshot loads.
  const matches=!!propertyId&&resolvedPropertyId===propertyId
  const currentFlags=matches?flags:SAFE_FLAGS
  const currentCommercial=matches?commercial:null
  return{flags:currentFlags,settings:matches?settings:EMPTY_SETTINGS,commercial:currentCommercial,status:matches?status:propertyId?"loading":"idle",enabled:key=>Boolean(currentFlags[key]),hasModule:key=>currentCommercial?.resolved_modules?.[key]===true}
}
