"use client"
import{useCallback,useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{DEFAULT_PLANNING_SETTINGS,normalizePlanningPreferences,planningPreferencesKey}from"./planningPreferencesModel.mjs"
export default function usePlanningPreferences(propertyId,zoomTest=false){
 const[account,setAccount]=useState(null),[stored,setStored]=useState({key:"",value:DEFAULT_PLANNING_SETTINGS})
 const key=planningPreferencesKey(account,propertyId)
 useEffect(()=>{let alive=true,revision=0;const apply=user=>{if(alive)setAccount(user?.id||null)};const{data:sub}=supabase.auth.onAuthStateChange((_event,session)=>{revision++;apply(session?.user)});const initial=revision;supabase.auth.getUser().then(({data,error})=>{if(alive&&initial===revision)apply(error?null:data?.user)}).catch(()=>{if(alive&&initial===revision)apply(null)});return()=>{alive=false;sub?.subscription?.unsubscribe()}},[])
 useEffect(()=>{if(!key){setStored({key:"",value:DEFAULT_PLANNING_SETTINGS});return}const read=()=>{let value=DEFAULT_PLANNING_SETTINGS;try{const personal=localStorage.getItem(key),legacy=localStorage.getItem("hl:pms-next:planning-settings:"+propertyId);value=normalizePlanningPreferences(JSON.parse(personal??legacy??"null"))}catch{}setStored({key,value})};read();const sync=event=>{if(event.key===key)read()};window.addEventListener("storage",sync);return()=>window.removeEventListener("storage",sync)},[key,propertyId])
 const ready=Boolean(key&&stored.key===key)
 useEffect(()=>{if(!ready||zoomTest)return;try{localStorage.setItem(key,JSON.stringify(normalizePlanningPreferences(stored.value)))}catch{}},[ready,key,stored.value])
 const setSettings=useCallback(update=>{setStored(current=>{if(current.key!==key)return current;const next=typeof update==="function"?update(current.value):update;return next===current.value?current:{key,value:next}})},[key])
 return [stored.key===key?stored.value:DEFAULT_PLANNING_SETTINGS,setSettings,ready]
}
