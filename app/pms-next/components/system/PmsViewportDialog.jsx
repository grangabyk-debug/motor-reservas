"use client"
import{useLayoutEffect,useRef}from"react"
import s from"./pmsViewportDialog.module.css"

// Native modal top layer is viewport-relative even under transformed,
// filtered, sticky or overflow-clipped PMS panels. Keeps theme inheritance.
export default function PmsViewportDialog({children,label,width=700,busy=false,onClose}){
 const ref=useRef(null)
 useLayoutEffect(()=>{
   const dialog=ref.current,previous=document.activeElement
   if(!dialog)return
   if(!dialog.open)dialog.showModal()
   return()=>{if(dialog.open)dialog.close();if(previous?.isConnected)previous.focus?.({preventScroll:true})}
 },[])
 const dismiss=()=>{if(!busy)onClose?.()}
 return <dialog ref={ref} className={s.viewport} aria-label={label} aria-modal="true" style={{"--hl-dialog-width":width+"px"}} onCancel={event=>{event.preventDefault();dismiss()}} onMouseDown={event=>{if(event.target===event.currentTarget)dismiss()}}>{children}</dialog>
}
