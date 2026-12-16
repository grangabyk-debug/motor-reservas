export function planningCleaningOptions(room){
 if(!room||room.activa===false||["mantenimiento","fuera_servicio"].includes(room.estado))return[]
 const state=room.estado,options=[];
 if(state!=="sucia")options.push(["sucia","Marcar sucia"]);
 if(state==="sucia")options.push(["limpieza","Iniciar limpieza"]);
 if(["sucia","limpieza","en_limpieza"].includes(state))options.push(["limpia","Marcar limpia"]);
 if(state==="limpia")options.push(["inspeccionada","Inspeccionar"]);
 return options;
}
export function inspectionChecklistReady(items,checked){return Array.isArray(items)&&items.every(item=>!item.required||checked.includes(String(item.id)))}
