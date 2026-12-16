const clean=(v,max)=>String(v??"").trim().slice(0,max)
export function guestDetailsPayload(draft){
 const time=clean(draft.arrivalTime,10)
 if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error("Revisá la hora estimada de llegada.")
 const email=clean(draft.email,254)
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error("Revisá el correo electrónico del titular.")
 return {email_huesped:email||null,dni_huesped:clean(draft.document,80)||null,direccion_huesped:clean(draft.address,240)||null,provincia_estado_huesped:clean(draft.province,120)||null,hora_llegada_estimada:time||null}
}
export function guestComposition(guests,minorValue){
 const total=Number(guests)
 if(!Number.isSafeInteger(total)||total<0)throw Error("Cantidad de huéspedes inválida.")
 if(minorValue==null||minorValue==="")return null
 const minors=Number(minorValue)
 if(!Number.isSafeInteger(minors)||minors<0||minors>total)throw Error("Los menores no pueden superar los huéspedes de la habitación.")
 return {adultos:total-minors,menores:minors}
}
export function roomCleaningStatus(room){
 const state=room?.currentOperationalStatus||room?.estado
 return ({sucia:{label:"Sucia",tone:"dirty"},limpia:{label:"Limpia",tone:"clean"},inspeccionada:{label:"Inspeccionada",tone:"clean"},mantenimiento:{label:"Mantenimiento actual",tone:"warning"},fuera_servicio:{label:"Fuera de servicio",tone:"warning"}})[state]||{label:"Sin estado de limpieza",tone:"neutral"}
}
