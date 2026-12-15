export function snapshot(value){if(value===null||typeof value!=="object")return value;if(Array.isArray(value))return value.map(snapshot);return Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,snapshot(value[k])]))}
export const changed=(a,b)=>JSON.stringify(snapshot(a))!==JSON.stringify(snapshot(b));
export const saveLabel=(dirty,busy,label="Guardar cambios")=>busy?"Guardando…":dirty?label:"Cambios guardados";

// A cancelled navigation changes nothing. An accepted discard clears registered drafts.
export function pendingEntries(registry,scope){return [...registry.entries()].filter(([,entry])=>entry.dirty&&(!scope||entry.scope===scope||scope==="planning"&&entry.scope==="reservations"))}
export function confirmPending(registry,scope,ask,onDiscard){const entries=pendingEntries(registry,scope);if(!entries.length)return true;if(!ask())return false;if(onDiscard){for(const [id,entry] of entries){entry.discard?.();registry.delete(id)}onDiscard()}return true}
export function discardWorkspace(mounted,previous,next,discard){const result=new Set(mounted);if(discard&&previous!==next)result.delete(previous);result.add(next);return result}

export async function confirmPendingAsync(registry,scope,ask,onDiscard){
 const entries=pendingEntries(registry,scope);if(!entries.length)return true
 if(!await ask())return false
 const current=pendingEntries(registry,scope)
 if(current.some(([id,entry])=>!entries.some(([originalId,original])=>originalId===id&&original===entry)))return false
 if(onDiscard&&current.length){for(const [id,entry] of current){entry.discard?.();registry.delete(id)}onDiscard()}
 return true
}
