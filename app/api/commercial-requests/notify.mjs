import{brandedTextEmail}from"../../../lib/transactionalEmail/brand.mjs";
const isEmail=v=>typeof v==="string"&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v);
export async function notifyCommercialRequest({id,data,env=process.env,fetcher=fetch}){
 if(!id||!env.RESEND_API_KEY||!env.HOTEL_EMAIL_FROM)return {confirmation:"unavailable",admin:"unavailable"};
 const admin=String(env.HL_COMMERCIAL_NOTIFY_EMAIL||env.HOTEL_SUPPORT_EMAIL||"").trim();
 const send=async(kind,to,subject,text)=>{
  if(!isEmail(to))return "unavailable";
  try{const response=await fetcher("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"commercial-request/"+id+"/"+kind},body:JSON.stringify({from:env.HOTEL_EMAIL_FROM,to:[to],subject,text,html:brandedTextEmail("Habitación Llena",text,{color:"#19283e"}),reply_to:"contacto@habitacionllena.com"}),signal:AbortSignal.timeout(8000)});return response.ok?"accepted":"unavailable"}catch{return "unavailable"}
 };
 const details=["Alojamiento: "+data.property_name,"Localidad: "+data.city,"Habitaciones: "+data.rooms,"Contacto: "+data.owner_name,"Email: "+data.email,"Teléfono: "+data.phone,"Interés: "+data.interest,...(data.consultation_at?["Horario solicitado: "+new Intl.DateTimeFormat("es-AR",{dateStyle:"full",timeStyle:"short",timeZone:"America/Argentina/Buenos_Aires"}).format(new Date(data.consultation_at))+" (Argentina) · pendiente de confirmación"]:[]),data.notes||""].join("\n");
 const greeting="Hola, "+data.owner_name+".\n\nGracias por interesarte en Habitación Llena. Recibimos tu solicitud para "+data.property_name+". Somos un equipo que conoce el día a día de la hotelería y queremos ayudarte a simplificar la gestión.\n\nVamos a revisar tus datos y ponernos en contacto para conversar sobre tu alojamiento. Si solicitaste una reunión, el horario queda pendiente de confirmación. Enviar la solicitud no activa una cuenta ni genera un cobro.\n\nGabriel, Vanina y el equipo de Habitación Llena\ncontacto@habitacionllena.com";
 const [confirmation,adminStatus]=await Promise.all([send("confirmation",data.email,"Recibimos tu solicitud · Habitación Llena",greeting),send("admin",admin,"Nueva solicitud comercial · Habitación Llena",details+"\n\nRevisá la ficha: https://www.habitacionllena.com/pms-admin/solicitudes?tab=solicitudes")]);
 return {confirmation,admin:adminStatus}
}
