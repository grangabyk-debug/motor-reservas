"use client"
import{useEffect,useLayoutEffect,useRef,useId}from"react"
import{changed,saveLabel,pendingEntries,confirmPending}from"./editState.mjs"
import "./saveChanges.css"
const pending=new Map()
const warning="Tenés cambios sin guardar. ¿Querés salir sin guardarlos?"
export function hasPending(scope){return pendingEntries(pending,scope).length>0}
export function confirmLeave(scope,onDiscard){return confirmPending(pending,scope,()=>window.confirm(warning),onDiscard)}
export function confirmDiscard(dirty){return !dirty||window.confirm(warning)}
export function clearAllPendingChanges(){pending.clear()}
export function clearPendingScope(scope){for(const [id,e] of pending)if(e.scope===scope)pending.delete(id)}
export function usePendingChanges(scope,dirty,discard){const id=useId(),callback=useRef(discard);callback.current=discard;useLayoutEffect(()=>{pending.set(id,{scope,dirty,discard:()=>callback.current?.()});return()=>pending.delete(id)},[id,scope,dirty]);return()=>pending.delete(id)}
export function useDraftChanges(scope,draft,initial,{enabled=true,newRecord=false}={}){const base=useRef(initial),dirty=enabled&&(newRecord||changed(draft,base.current));const clear=usePendingChanges(scope,dirty);return{dirty,close:fn=>{if(confirmDiscard(dirty))fn?.()},reset:value=>{base.current=value;clear()}}}
export function useUnsavedPageGuard(){useEffect(()=>{const unload=e=>{if(hasPending()){e.preventDefault();e.returnValue=""}};const links=e=>{const a=e.target?.closest?.("a[href]");if(!a||a.target==="_blank"||a.hasAttribute("download")||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;const url=new URL(a.href,location.href);if(url.href===location.href||url.origin===location.origin&&url.pathname===location.pathname&&url.search===location.search)return;if(!confirmLeave(undefined,()=>{})){e.preventDefault();e.stopPropagation()}};window.addEventListener("beforeunload",unload);document.addEventListener("click",links,true);return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",links,true)}},[])}
export function SaveChanges({dirty,busy=false,disabled=false,label="Guardar cambios",cleanLabel="Cambios guardados",className="",type="button",onClick,style}){return <button type={type} className={className+" hl-save-changes"} data-save-state={busy?"saving":dirty?"dirty":"clean"} disabled={busy||disabled||!dirty} onClick={onClick} style={style}>{!dirty&&!busy?cleanLabel:saveLabel(dirty,busy,label)}</button>}
