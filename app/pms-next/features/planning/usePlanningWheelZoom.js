"use client"
import{useEffect,useLayoutEffect,useRef}from"react"
import{normalizeZoom,zoomStep,wheelPixels,zoomScrollLeft}from"./planningZoom.mjs"
export default function usePlanningWheelZoom({zoom,onZoom,locked}){
 const ref=useRef(null),latest=useRef({zoom,onZoom,locked}),pending=useRef(null),acc=useRef(0),last=useRef(0)
 latest.current={zoom,onZoom,locked}
 useLayoutEffect(()=>{const node=ref.current,a=pending.current;if(!node||!a)return;const current=normalizeZoom(zoom);if(current!==a.next){if(current!==a.old)pending.current=null;return}node.scrollLeft=zoomScrollLeft(a.left,a.offset,a.old,current,node.scrollWidth-node.clientWidth);pending.current=null},[zoom])
 useEffect(()=>{const node=ref.current;if(!node)return
 function wheel(e){if(e.ctrlKey||e.metaKey||e.altKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)||!e.deltaY)return
 const box=node.getBoundingClientRect(),room=parseFloat(getComputedStyle(node).getPropertyValue("--room-width"))||190,offset=e.clientX-box.left-node.clientLeft-room
 if(offset<0||offset>=node.clientWidth-room)return
 if(latest.current.locked||e.buttons||node.querySelector('[data-planning-resizing="true"]')){e.preventDefault();return}
 if(e.shiftKey){e.preventDefault();node.scrollTop+=wheelPixels(e.deltaY,e.deltaMode,node.clientHeight);return}
 if(!latest.current.onZoom)return;e.preventDefault()
 const now=performance.now(),delta=wheelPixels(e.deltaY,e.deltaMode,node.clientHeight);if(now-last.current>180||Math.sign(acc.current)!==Math.sign(delta))acc.current=0;last.current=now;acc.current+=delta
 if(Math.abs(acc.current)<32)return
 const steps=Math.max(1,Math.min(4,Math.floor(Math.abs(acc.current)/64))),direction=-Math.sign(acc.current);acc.current=0
 const old=normalizeZoom(latest.current.zoom),next=zoomStep(pending.current?.next??old,direction,steps)
 if(next===(pending.current?.next??old))return
 if(next===old){pending.current=null;latest.current.onZoom(next);return}
 pending.current={old,next,left:node.scrollLeft,offset};latest.current.onZoom(next)
 }
 node.addEventListener("wheel",wheel,{passive:false});return()=>{node.removeEventListener("wheel",wheel);pending.current=null;acc.current=0}
 },[])
 return ref
}
