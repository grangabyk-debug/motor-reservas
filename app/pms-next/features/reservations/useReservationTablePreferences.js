"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{normalizeTablePreferences,reservationPreferenceKey}from"./reservationTablePreferences.mjs"
const defaults=()=>normalizeTablePreferences(null)
export default function useReservationTablePreferences(propertyId){
 const[entry,setEntry]=useState(()=>({key:null,prefs:defaults()}))
 useEffect(()=>{
  let active=true
  const restore=session=>{
   if(!active)return
   const key=reservationPreferenceKey(session?.user?.id,propertyId)
   setEntry(old=>{
    if(old.key===key)return old
    let prefs=defaults()
    if(key)try{prefs=normalizeTablePreferences(JSON.parse(window.localStorage.getItem(key)||"null"))}catch{}
    return{key,prefs}
   })
  }
  const{data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>restore(session))
  return()=>{active=false;subscription.unsubscribe()}
 },[propertyId])
 useEffect(()=>{if(entry.key)try{window.localStorage.setItem(entry.key,JSON.stringify(entry.prefs))}catch{}},[entry])
 function update(field,value){setEntry(old=>({...old,prefs:normalizeTablePreferences({...old.prefs,[field]:typeof value==="function"?value(old.prefs[field]):value})}))}
 return{favorites:entry.prefs.favorites,setFavorites:v=>update("favorites",v),tableFilters:entry.prefs.filters,setTableFilters:v=>update("filters",v),tableColumns:entry.prefs.columns,setTableColumns:v=>update("columns",v),tableSort:entry.prefs.sort,setTableSort:v=>update("sort",v),tablePageSize:entry.prefs.pageSize,setTablePageSize:v=>update("pageSize",v)}
}
