"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
export default function useCashReceiptDrawer(propertyId,initialSession){
 const[shifts,setShifts]=useState([]),[choice,setChoice]=useState(""),[loaded,setLoaded]=useState(null),[error,setError]=useState("")
 const initialId=initialSession?.id||""
 useEffect(()=>{let active=true;setLoaded(null);setError("");setChoice("");setShifts([]);if(!propertyId)return;supabase.from("hotel_cash_sessions").select("id,drawer_name").eq("property_id",propertyId).eq("status","open").order("opened_at").then(r=>{if(!active)return;if(r.error){setError(r.error.message);return}const rows=r.data||[];setShifts(rows);setChoice(rows.length===1?rows[0].id:"");setLoaded(propertyId)}).catch(e=>{if(active)setError(e.message||"No se pudieron cargar las cajas.")});return()=>{active=false}},[propertyId,initialId])
 return{shifts,choice,setChoice,session:loaded===propertyId?shifts.find(r=>r.id===choice)||null:null,ready:loaded===propertyId,error}
}
