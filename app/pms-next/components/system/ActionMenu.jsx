"use client"
import {useEffect,useId,useRef,useState} from "react"
import s from "./actionMenu.module.css"

import {menuPosition} from "./menuPosition.mjs"

export default function ActionMenu({label,children}){
 const id=useId(),trigger=useRef(null),panel=useRef(null)
 const [open,set]=useState(false)
 function place(){
  const node=panel.current,button=trigger.current
  if(!node||!button)return
  const {left,top}=menuPosition(button.getBoundingClientRect(),node.offsetWidth,node.offsetHeight,document.documentElement.clientWidth,window.innerHeight)
  node.style.left=left+"px";node.style.top=top+"px"
 }
 useEffect(()=>{
  if(!open)return
  function outside(e){
   const node=panel.current
   if(node&&!node.contains(e.target)&&!trigger.current?.contains(e.target))node.hidePopover()
  }
  window.addEventListener("resize",place)
  document.addEventListener("scroll",outside,true)
  document.addEventListener("focusin",outside)
  return()=>{window.removeEventListener("resize",place);document.removeEventListener("scroll",outside,true);document.removeEventListener("focusin",outside)}
 },[open])
 return <>
  <button ref={trigger} className={s.trigger} type="button" popoverTarget={id} aria-expanded={open} title={label} aria-label={label}>
   <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{[4,12,20].map(x=><circle key={x} cx={x} cy="12" r="2"/>)}</svg>
  </button>
  <div ref={panel} id={id} role="group" aria-label={label} popover="auto" className={s.panel}
   onToggle={e=>{const visible=e.currentTarget.matches(":popover-open");set(visible);if(visible)place()}}
   onClick={e=>{if(e.target.closest("button:not(:disabled)"))panel.current?.hidePopover()}}>
   {children}
  </div>
 </>
}
