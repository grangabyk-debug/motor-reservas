"use client"
import{useEffect,useId,useLayoutEffect,useRef,useState}from"react"
import{createPortal}from"react-dom"
import PmsIcon from"./PmsIcons"
import{sessionMenuPosition}from"./tooltipPosition.mjs"
import s from"./sessionMenu.module.css"
export default function SessionMenu({onSignOut,compact=false,mobile=false}){
 const id=useId(),trigger=useRef(null),panel=useRef(null),action=useRef(null),lock=useRef(false),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[position,setPosition]=useState(null);
 function close(restore=false){if(lock.current)return;setOpen(false);setPosition(null);setError("");if(restore)trigger.current?.focus()}
 useLayoutEffect(()=>{if(!open)return;function place(){const a=trigger.current?.getBoundingClientRect(),p=panel.current?.getBoundingClientRect();if(!a||!p)return;const side=trigger.current.closest("aside")?.getBoundingClientRect();setPosition(sessionMenuPosition(a,p,window.innerWidth,window.innerHeight,{compact,mobile,sidebarRight:side?.right}))}place();window.addEventListener("resize",place);window.addEventListener("scroll",place,true);return()=>{window.removeEventListener("resize",place);window.removeEventListener("scroll",place,true)}},[open,compact,mobile,error,busy]);
 useEffect(()=>{if(!open)return;action.current?.focus();const outside=e=>{if(!trigger.current?.contains(e.target)&&!panel.current?.contains(e.target))close()},escape=e=>{if(e.key==="Escape"){e.stopPropagation();close(true)}};document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape)}},[open]);
 async function submit(){if(lock.current||!onSignOut)return;lock.current=true;setBusy(true);setError("");try{const result=await onSignOut();if(result===false){lock.current=false;close(true)}}catch{setError("No se pudo cerrar sesión. Volvé a intentar.")}finally{lock.current=false;setBusy(false)}}
 if(!onSignOut)return null;
 return <><button ref={trigger} type="button" className={s.power} data-mobile={mobile} aria-label="Abrir menú de sesión" aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>{if(open)close();else setOpen(true)}}><PmsIcon name="power" size={18}/></button>{open&&trigger.current?.closest("[data-theme][data-sidebar]")&&createPortal(<div ref={panel} id={id} className={s.panel} role="group" aria-label="Sesión" style={position||{visibility:"hidden",left:0,top:0}}><button ref={action} type="button" className={s.exit} disabled={busy} onClick={submit}><span className={s.menuIcon}><PmsIcon name="power" size={16}/></span><span>{busy?"Cerrando sesión…":"Cerrar sesión"}</span></button>{error&&<p role="alert">{error}</p>}</div>,trigger.current.closest("[data-theme][data-sidebar]"))}</>
}
