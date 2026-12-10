"use client"
import{createContext,useCallback,useContext,useEffect,useRef,useState}from"react"
import{supabase}from"../../lib/supabase"

export const CommercialRequestContext=createContext(null)
export const useCommercialRequestInbox=()=>useContext(CommercialRequestContext)
const EMPTY={rows:[],total:0,newCount:0,loading:true,error:""}
export function useCommercialRequestMonitor(enabled){
 const[state,setState]=useState(EMPTY),[notice,setNotice]=useState(null),[desktop,setDesktop]=useState("unsupported")
 const known=useRef(null),inflight=useRef(null),active=useRef(false),epoch=useRef(0)
 useEffect(()=>{if(typeof Notification!=="undefined")setDesktop(Notification.permission)},[])
 const refresh=useCallback(async()=>{
  if(!active.current)return
  if(inflight.current)return inflight.current
  const generation=epoch.current
  const task=(async()=>{
   try{
    const [list,count]=await Promise.all([
     supabase.from("hl_commercial_requests").select("id,owner_name,email,phone,property_name,city,rooms,interest,notes,status,created_at",{count:"exact"}).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(200),
     supabase.from("hl_commercial_requests").select("id",{count:"exact",head:true}).eq("status","new")
    ])
    if(!active.current||generation!==epoch.current)return
    if(list.error||count.error)throw Error("No se pudieron consultar las solicitudes.")
    const rows=list.data||[],ids=new Set(rows.map(r=>r.id)),previous=known.current
    const arrivals=previous?rows.filter(r=>r.status==="new"&&!previous.has(r.id)):[]
    known.current=ids
    setState({rows,total:list.count??rows.length,newCount:count.count??rows.filter(r=>r.status==="new").length,loading:false,error:""})
    if(arrivals.length){
      const title=arrivals.length===1?"Nueva solicitud comercial":arrivals.length+" nuevas solicitudes comerciales"
      const message=arrivals.length===1?arrivals[0].property_name+" · "+arrivals[0].city:"Tenés nuevos alojamientos interesados."
      setNotice({title,message})
      if(typeof Notification!=="undefined"&&Notification.permission==="granted"&&document.visibilityState!=="visible"){
       try{const n=new Notification("Habitación Llena · "+title,{body:"Ingresá al panel para revisar las solicitudes.",tag:"hl-commercial-requests"});n.onclick=()=>{window.focus();location.assign("/pms-admin/solicitudes");n.close()}}catch{}
      }
    }
   }catch{if(active.current&&generation===epoch.current)setState(prev=>({...prev,loading:false,error:"No se pudo actualizar la bandeja. Reintentando…"}))}
  })()
  inflight.current=task
  try{await task}finally{if(inflight.current===task)inflight.current=null}
 },[])
 useEffect(()=>{
  if(!enabled){active.current=false;epoch.current++;inflight.current=null;return}
  active.current=true;refresh()
  const timer=window.setInterval(refresh,15000)
  const visible=()=>{if(document.visibilityState==="visible")refresh()}
  window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",visible)
  return()=>{active.current=false;epoch.current++;inflight.current=null;window.clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",visible)}
 },[enabled,refresh])
 async function enableDesktop(){if(typeof Notification==="undefined")return;try{setDesktop(await Notification.requestPermission())}catch{}}
 return{...state,notice,dismiss:()=>setNotice(null),desktop,enableDesktop,refresh}
}
