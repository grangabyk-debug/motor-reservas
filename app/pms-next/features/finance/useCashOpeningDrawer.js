"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
export default function useCashOpeningDrawer({mode,propertyId,drawers,selectedDrawerId,setOpeningArs,setOpeningUsd,setError}){
 const[drawerId,setDrawerId]=useState(""),[previousTurn,setPreviousTurn]=useState(null)
 useEffect(()=>{if(mode==="open")setDrawerId(drawers.find(d=>d.active&&d.id===selectedDrawerId)?.id||drawers.find(d=>d.active&&d.is_default)?.id||drawers.find(d=>d.active)?.id||"")},[mode,propertyId])
 useEffect(()=>{if(mode!=="open"||!drawerId)return;let cancelled=false;setPreviousTurn(null);setOpeningArs("0");setOpeningUsd("0");const drawer=drawers.find(d=>d.id===drawerId);if(!drawer)return;let query=supabase.from("hotel_cash_sessions").select("id,closed_at,closing_amount,closing_amount_usd,notes").eq("property_id",propertyId).eq("status","closed");query=drawer.is_default?query.or("drawer_id.eq."+drawerId+",drawer_id.is.null"):query.eq("drawer_id",drawerId);query.order("closed_at",{ascending:false}).limit(1).maybeSingle().then(r=>{if(!cancelled){if(r.error)setError(r.error.message);else setPreviousTurn(r.data||null)}});return()=>{cancelled=true}},[mode,propertyId,drawerId])
 return{drawerId,setDrawerId,previousTurn}
}
