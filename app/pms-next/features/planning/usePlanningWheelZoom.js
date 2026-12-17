"use client"
import{useEffect,useLayoutEffect,useRef}from"react"
import{nextPlanningZoom,planningWheelStep,wheelPixels,zoomScrollLeft}from"./planningZoom.mjs"

export default function usePlanningWheelZoom({zoom,onZoom,locked}){
 const ref=useRef(null),latest=useRef({zoom,onZoom,locked}),pointer=useRef(null)
 useLayoutEffect(()=>{
  const node=ref.current,previous=latest.current.zoom
  latest.current={zoom,onZoom,locked}
  if(!node||zoom===previous)return
  const anchor=pointer.current
  pointer.current=null
  const room=parseFloat(getComputedStyle(node).getPropertyValue("--room-width"))||190
  const offset=anchor?.offset??Math.max(0,(node.clientWidth-room)/2)
  node.scrollLeft=zoomScrollLeft(anchor?.left??node.scrollLeft,offset,previous,zoom,node.scrollWidth-node.clientWidth)
 },[zoom,onZoom,locked])

 useEffect(()=>{
  const node=ref.current
  if(!node)return
  let gesture=null
  function wheel(e){
   const mode=e.deltaMode,delta=e.deltaY
   if(e.ctrlKey||e.metaKey||e.altKey||!delta||Math.abs(e.deltaX)>Math.abs(delta))return
   const box=node.getBoundingClientRect()
   const room=parseFloat(getComputedStyle(node).getPropertyValue("--room-width"))||190
   const offset=e.clientX-box.left-node.clientLeft-room
   if(offset<0||offset>=node.clientWidth-room)return
   const {zoom,onZoom,locked}=latest.current
   if(!onZoom||locked||e.buttons||node.querySelector('[data-planning-resizing="true"]'))return
   if(e.shiftKey){
    e.preventDefault()
    node.scrollTop+=wheelPixels(delta,mode,node.clientHeight)
    gesture=null
    return
   }
   e.preventDefault()
   gesture=planningWheelStep(gesture,delta,mode,performance.now())
   const direction=gesture.step
   if(!direction)return
   if(nextPlanningZoom(zoom,direction)!==zoom)pointer.current={left:node.scrollLeft,offset}
   onZoom(value=>nextPlanningZoom(value,direction))
  }
  node.addEventListener("wheel",wheel,{passive:false,capture:true})
  return()=>{node.removeEventListener("wheel",wheel,true);pointer.current=null}
 },[])
 return ref
}
