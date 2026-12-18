"use client"
import {useCallback,useEffect,useRef,useState} from "react"
import {readSetupData} from "./setupData"

export default function useSetupReview(propertyId,active){
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState("")
 const pending=useRef(null),last=useRef(0)
 const load=useCallback(async()=>{
   if(!propertyId||!active)return
   pending.current?.abort()
   const request=new AbortController()
   pending.current=request
   const current=()=>pending.current===request
   const timer=setTimeout(()=>request.abort(),15000)
   setLoading(true)
   setError("")
   let partial=false
   try{
     const next=await readSetupData(propertyId,{signal:request.signal,onBasics:basics=>{
       if(current()){
         partial=true
         setData(prev=>prev?.propertyId===propertyId&&prev.coverage?prev:basics)
       }
     }})
     if(current()){setData(next);last.current=Date.now()}
   }catch{
     if(current())setError(partial?"No pudimos verificar las tarifas. Podés seguir con los demás pasos.":"No pudimos actualizar la configuración. Revisá tu conexión y volvé a intentar.")
   }finally{
     clearTimeout(timer)
     if(current()){pending.current=null;setLoading(false)}
   }
 },[propertyId,active])
 useEffect(()=>{
   if(!active)return
   load()
   let timer
   function refresh(event){
     if(event.detail?.propertyId&&String(event.detail.propertyId)!==String(propertyId))return
     if(event.type==="focus"&&(pending.current||Date.now()-last.current<30000))return
     clearTimeout(timer)
     timer=setTimeout(load,200)
   }
   const events=["hl:rates-updated","hl:property-settings-updated","focus"]
   events.forEach(name=>window.addEventListener(name,refresh))
   return()=>{
     clearTimeout(timer)
     pending.current?.abort()
     pending.current=null
     events.forEach(name=>window.removeEventListener(name,refresh))
   }
 },[load,active,propertyId])
 return {data:data?.propertyId===propertyId?data:null,error,loading,load}
}
