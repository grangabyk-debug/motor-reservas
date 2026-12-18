import {useState,useEffect} from "react"
import {DEFAULT_PREFS} from "../../core/productDefaults.mjs"
const localDate=(timezone,now=new Date())=>{
 try{
  return new Intl.DateTimeFormat("sv-SE",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(now)
 }catch{return new Intl.DateTimeFormat("sv-SE",{timeZone:DEFAULT_PREFS.timezone}).format(now)}
}
export default function useRateToday(timezone=DEFAULT_PREFS.timezone){
 const [now,setNow]=useState(()=>new Date())
 useEffect(()=>{
  const refresh=()=>setNow(new Date())
  const tick=setInterval(refresh,30000)
  window.addEventListener("focus",refresh)
  return()=>{clearInterval(tick);window.removeEventListener("focus",refresh)}
 },[])
 return localDate(timezone,now)
}
