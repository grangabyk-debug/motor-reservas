"use client"
import{createContext,useCallback,useContext,useEffect,useRef,useState}from"react"
import{supabase}from"../../lib/supabase"

export const CommercialRequestContext=createContext(null)
export const useCommercialRequestInbox=()=>useContext(CommercialRequestContext)
const EMPTY={rows:[],total:0,newCount:0,loading:true,error:""}
const SUPPORT_EMPTY={pending:0,urgent:0,ideas:0,loading:true,error:""}
const waiting=["open","waiting_support"]
export function useCommercialRequestMonitor(enabled){
 const[state,setState]=useState(EMPTY),[support,setSupport]=useState(SUPPORT_EMPTY),[notice,setNotice]=useState(null),[supportNotice,setSupportNotice]=useState(null),[desktop,setDesktop]=useState("unsupported")
 const known=useRef(null),knownSupport=useRef(null),inflight=useRef(null),active=useRef(false),epoch=useRef(0)
 useEffect(()=>{if(typeof Notification!=="undefined")setDesktop(Notification.permission)},[])
 function desktopAlert(title,body,tag,href){
  if(typeof Notification==="undefined"||Notification.permission!=="granted"||document.visibilityState==="visible")return
  try{const n=new Notification("Habitación Llena · "+title,{body,tag,silent:true});n.onclick=()=>{window.focus();location.assign(href);n.close()}}catch{}
 }
 const refresh=useCallback(async()=>{
  if(!active.current)return
  if(inflight.current)return inflight.current
  const generation=epoch.current
  const current=()=>active.current&&generation===epoch.current
  const commercial=async()=>{
   try{
    const [list,count]=await Promise.all([
     supabase.from("hl_commercial_requests").select("id,owner_name,email,phone,property_name,city,rooms,interest,notes,status,created_at,handled_by,handled_at,consultation_at",{count:"exact"}).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(200),
     supabase.from("hl_commercial_requests").select("id",{count:"exact",head:true}).eq("status","new")
    ])
    if(!current())return
    if(list.error||count.error)throw Error("No se pudieron consultar las solicitudes.")
    const rows=list.data||[],ids=new Set(rows.map(r=>r.id)),previous=known.current
    const arrivals=previous?rows.filter(r=>r.status==="new"&&!previous.has(r.id)):[]
    known.current=ids
    setState({rows,total:list.count??rows.length,newCount:count.count??rows.filter(r=>r.status==="new").length,loading:false,error:""})
    if(arrivals.length){
      const title=arrivals.length===1?"Nueva solicitud comercial":arrivals.length+" nuevas solicitudes comerciales"
      const message=arrivals.length===1?arrivals[0].property_name+" · "+arrivals[0].city:"Tenés nuevos alojamientos interesados."
      setNotice({title,message,eventKeys:arrivals.map(r=>"commercial:"+r.id)})
      desktopAlert(title,"Ingresá al panel para revisar las solicitudes.","hl-commercial-requests","/pms-admin/solicitudes")
    }
   }catch{if(current())setState(prev=>({...prev,loading:false,error:"No se pudo actualizar la bandeja. Reintentando…"}))}
  }
  const humanSupport=async()=>{
   try{
    const [threads,count,urgent,ideas]=await Promise.all([
     supabase.from("hotel_support_threads").select("id,subject,priority,status,last_message_at,created_at").in("status",waiting).order("last_message_at",{ascending:false}).order("id",{ascending:false}).limit(500),
     supabase.from("hotel_support_threads").select("id",{count:"exact",head:true}).in("status",waiting),
     supabase.from("hotel_support_threads").select("id",{count:"exact",head:true}).in("status",waiting).in("priority",["high","urgent"]),
     supabase.from("hotel_product_feedback").select("id",{count:"exact",head:true}).eq("status","received")
    ])
    if(!current())return
    if([threads,count,urgent,ideas].some(r=>r.error))throw Error("No se pudo consultar soporte.")
    const rows=threads.data||[],previous=knownSupport.current
    const next=new Map(rows.map(r=>[r.id,r.last_message_at||r.created_at]))
    const arrivals=previous?rows.filter(r=>!previous.has(r.id)||previous.get(r.id)!==next.get(r.id)):[]
    knownSupport.current=next
    setSupport({pending:count.count??rows.length,urgent:urgent.count??0,ideas:ideas.count??0,loading:false,error:""})
    if(arrivals.length){
     const priority=arrivals.some(r=>["high","urgent"].includes(r.priority))
     const title=priority?"Soporte prioritario":arrivals.length===1?"Nuevo mensaje de soporte":arrivals.length+" consultas requieren atención"
     setSupportNotice({title,message:arrivals.length===1?arrivals[0].subject:"Hay nuevas consultas de los hoteles.",priority,threadId:arrivals[0].id,eventKeys:arrivals.filter(r=>["high","urgent"].includes(r.priority)).map(r=>"support:"+r.id+":"+next.get(r.id))})
     desktopAlert(title,"Un alojamiento necesita atención humana.","hl-human-support","/pms-admin#soporte")
    }
    if(!rows.length)setSupportNotice(null)
   }catch{if(current())setSupport(prev=>({...prev,loading:false,error:"No se pudo actualizar soporte. Reintentando…"}))}
  }
  const task=Promise.all([commercial(),humanSupport()])
  inflight.current=task
  try{await task}finally{if(inflight.current===task)inflight.current=null}
 },[])
 useEffect(()=>{
  if(!enabled){active.current=false;epoch.current++;inflight.current=null;return}
  active.current=true;refresh()
  const timer=window.setInterval(refresh,10000)
  const visible=()=>{if(document.visibilityState==="visible")refresh()}
  window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",visible)
  window.addEventListener("hl:admin-support-changed",refresh)
  return()=>{active.current=false;epoch.current++;inflight.current=null;window.clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",visible);window.removeEventListener("hl:admin-support-changed",refresh)}
 },[enabled,refresh])
 async function enableDesktop(){if(typeof Notification==="undefined")return;try{setDesktop(await Notification.requestPermission())}catch{}}
 return{...state,support,notice,supportNotice,dismiss:()=>setNotice(null),dismissSupport:()=>setSupportNotice(null),desktop,enableDesktop,refresh}
}
