"use client"
import{useCallback,useEffect,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{DEFAULT_PLANNING_SETTINGS,planningPreferencesKey,readPlanningPreferences,savePlanningChanges,syncPlanningPreferences}from"./planningPreferencesModel.mjs"
export default function usePlanningPreferences(propertyId,trial){
 const[account,setAccount]=useState(null),[stored,setStored]=useState({key:"",value:DEFAULT_PLANNING_SETTINGS})
 const base=planningPreferencesKey(account,propertyId)
 const trialKey=base&&["first","reopen"].includes(trial)?base+":idle-check-7":""
 const key=trialKey||base
 useEffect(()=>{let alive=true,revision=0;const apply=user=>{if(alive)setAccount(user?.id||null)};const{data:sub}=supabase.auth.onAuthStateChange((_event,session)=>{revision++;apply(session?.user)});const initial=revision;supabase.auth.getUser().then(({data,error})=>{if(alive&&initial===revision)apply(error?null:data?.user)}).catch(()=>{if(alive&&initial===revision)apply(null)});return()=>{alive=false;sub?.subscription?.unsubscribe()}},[])
 const previous=useRef(null)
 useEffect(()=>{
  if(!key){setStored({key:"",value:DEFAULT_PLANNING_SETTINGS});return}
  if(trialKey&&trial==="first"){
   window.localStorage.removeItem(trialKey+":periodZoom")
   window.localStorage.setItem(trialKey,JSON.stringify({rangeDays:14,zoom:38,periodZoom:38}))
  }
  function read(){
   try{return readPlanningPreferences(window.localStorage,key,propertyId)}
   catch{return DEFAULT_PLANNING_SETTINGS}
  }
  setStored({key,value:read()})
  function sync(event){
   if(event.key!==key)return
   const incoming=read()
   setStored(current=>current.key!==key?current:{key,value:syncPlanningPreferences(current.value,incoming)})
  }
  window.addEventListener("storage",sync)
  return()=>window.removeEventListener("storage",sync)
 },[key,propertyId])
 const ready=Boolean(key&&stored.key===key)
 useEffect(()=>{
  const prior=previous.current
  previous.current=stored
  if(!ready||prior?.key!==key)return
  try{savePlanningChanges(window.localStorage,key,prior.value,stored.value,stored.local===true)}catch{}
 },[ready,key,stored])
 const setSettings=useCallback(update=>{
  setStored(current=>{
   if(current.key!==key)return current
   const next=typeof update==="function"?update(current.value):update
   return next===current.value?current:{key,value:next,local:true}
  })
 },[key])
 return [stored.key===key?stored.value:DEFAULT_PLANNING_SETTINGS,setSettings,ready,ready?trialKey:""]
}
