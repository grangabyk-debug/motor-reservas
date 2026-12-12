export function snapshot(value){if(value===null||typeof value!=="object")return value;if(Array.isArray(value))return value.map(snapshot);return Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,snapshot(value[k])]))}
export const changed=(a,b)=>JSON.stringify(snapshot(a))!==JSON.stringify(snapshot(b));
export const saveLabel=(dirty,busy,label="Guardar cambios")=>busy?"Guardando…":dirty?label:"Cambios guardados";
