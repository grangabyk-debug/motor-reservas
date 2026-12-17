"use client"
import{useLayoutEffect,useState}from"react"
import{planningPeriodDayWidth}from"./planningCalendarPresentation.mjs"
export default function usePlanningViewport(ref,range,zoom,expanded){
 const[base,setBase]=useState(38)
 useLayoutEffect(()=>{
  const node=ref.current
  if(!node)return
  function measure(){setBase(planningPeriodDayWidth(node.clientWidth,parseFloat(getComputedStyle(node).getPropertyValue("--room-width"))||190,range,38))}
  measure()
  const observer=new ResizeObserver(measure)
  observer.observe(node)
  return()=>observer.disconnect()
 },[ref,range,expanded])
 return range===52?zoom:base*zoom/38
}
