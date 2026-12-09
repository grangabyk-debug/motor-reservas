import SignupForm from "./SignupForm"
export const metadata={title:"Solicitar acceso | Habitación Llena",description:"Solicitá una prueba del PMS o una consulta de gestión hotelera."}
export default async function RegistroPage({searchParams}){const p=await searchParams;return <SignupForm initialInterest={p?.interes==="gestion"?"gestion":"pms"}/>}
