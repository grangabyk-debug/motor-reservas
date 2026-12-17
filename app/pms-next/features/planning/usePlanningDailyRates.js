"use client"
import{useEffect,useMemo,useState}from"react"
import{readRateSnapshot}from"../rates/rateWorkspaceData"
import{calendarIndex}from"../rates/rateMatrixModel.mjs"
import{pricingFromSettings}from"../../core/currency"
import{commercialPriceFromNet,normalizeTaxSettings,priceTaxShortLabel}from"../../core/priceTax"

export default function usePlanningDailyRates(propertyId,days,enabled){
 const start=days[0],end=days.at(-1),key=propertyId+":"+start+":"+end
 const[state,setState]=useState(null)
 useEffect(()=>{
  if(!enabled||!propertyId||!start||!end)return
  let alive=true,revision=0
  function load(){const current=++revision;readRateSnapshot(propertyId,start,end).then(snapshot=>{if(alive&&current===revision)setState({key,snapshot})},()=>{if(alive&&current===revision)setState({key,error:true})})}
  load()
  window.addEventListener("hl:property-settings-updated",load);window.addEventListener("hl:pms-data-updated",load);window.addEventListener("focus",load)
  return()=>{alive=false;window.removeEventListener("hl:property-settings-updated",load);window.removeEventListener("hl:pms-data-updated",load);window.removeEventListener("focus",load)}
 },[key,enabled,propertyId,start,end])
 return useMemo(()=>{
  if(!enabled)return null
  if(state?.key!==key)return{loading:true}
  if(state.error)return{error:true}
  const snap=state.snapshot,taxes=normalizeTaxSettings(snap.settings.taxes||{})
  return{index:calendarIndex(snap.rooms,snap.rates),currency:pricingFromSettings(snap.settings).rateCurrency,taxLabel:priceTaxShortLabel(taxes),toCommercial:value=>commercialPriceFromNet(value,taxes)}
 },[state,key,enabled])
}
