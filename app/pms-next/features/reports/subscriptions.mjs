export const reportLabels={arrivals:"Llegadas del día",departures:"Salidas del día",in_house:"Estadías previstas para la noche",activity:"Reservas creadas ayer"}
export const audiences={owner:"Propietario",manager:"Gerencia",admin:"Administración",reception:"Recepción",night_audit:"Auditoría nocturna"}
export const frequencies={daily:"Todos los días",weekly:"Una vez por semana",monthly:"Primer día de cada mes"}
export const weekdays=["lunes","martes","miércoles","jueves","viernes","sábado","domingo"]
export const scheduleText=s=>(s.cadence==="weekly"?"Cada "+weekdays[s.weekday-1]:frequencies[s.cadence])+" · "+s.hour_local.slice(0,5)
export const localTime=(t,zone)=>t?new Intl.DateTimeFormat("es-AR",{timeZone:zone,day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(new Date(t)):"—"
export function ruleValues(draft){
 const {report,cadence,hour_local,zone,audience,destination}=draft
 if(!Object.hasOwn(reportLabels,report)||!Object.hasOwn(frequencies,cadence)||!Object.hasOwn(audiences,audience)||!["email","inbox"].includes(destination))throw Error("Elegí informe, frecuencia, rol y destino.")
 const address=destination==="email"?String(draft.address||"").trim():""
 if(destination==="email"&&(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)||address.length>254))throw Error("Revisá el correo del destinatario.")
 const weekday=cadence==="weekly"?Number(draft.weekday):1
 if(!Number.isInteger(weekday)||weekday<1||weekday>7||!/^([01]\d|2[0-3]):[0-5]\d$/.test(hour_local))throw Error("Revisá el día y el horario.")
 if(!zone||!zone.trim())throw Error("Falta la zona horaria del hotel.")
 try{new Intl.DateTimeFormat("es-AR",{timeZone:zone})}catch{throw Error("Revisá la zona horaria del hotel.")}
 return {report,cadence,weekday,hour_local,zone,audience,destination,address}
}
export function deliveryLabel(run){
 if(!run)return "Sin entregas"
 return run.destination==="email"?"Preparado · sin envío":"Disponible en el PMS"
}
