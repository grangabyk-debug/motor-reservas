import SignupForm from "./SignupForm"
import{requestIntent}from"../marketing/commercialIntake.mjs"
export const metadata={title:"Solicitar demo o reunión | Habitación Llena",description:"Solicitá una demo del PMS, una videollamada o una consulta de gestión hotelera."}
export default async function RegistroPage({searchParams}){const p=await searchParams,interest=["gestion","ambos"].includes(p?.interes)?p.interes:"pms";return <SignupForm initialInterest={interest} initialService={p?.servicio} initialRooms={p?.habitaciones} initialExtras={typeof p?.extras==="string"?p.extras.split(","):[]} initialIntent={requestIntent({mode:p?.modo,consultation:p?.asesoria,interest})}/>}
