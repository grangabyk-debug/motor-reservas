export const PLANNING_SHORTCUTS=[["f","Buscar reserva"],["h","Ir a hoy"],["o","Mostrar u ocultar ocupación"],["a","Mostrar u ocultar disponibilidad"]]
export function planningShortcut(event,{enabled=false,busy=false,editable=false,insideToolbar=false}={}){
 if(!enabled||busy||editable||!insideToolbar||event.defaultPrevented||event.repeat||event.isComposing||!event.altKey||!event.shiftKey||event.ctrlKey||event.metaKey)return null
 const key=String(event.key||"").toLowerCase()
 return PLANNING_SHORTCUTS.some(([id])=>id===key)?key:null
}
