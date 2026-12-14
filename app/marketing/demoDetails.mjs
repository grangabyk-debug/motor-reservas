// Customer-provided values only. Google place IDs are optional references, never verification of ownership.
export const BUSINESS_TYPES=["Hotel","Hostería o posada","Hostel","Cabañas o apart hotel","Alquiler vacacional","Otro alojamiento"];
export const ORGANIZATIONS=["Propiedad independiente","Parte de un grupo o cadena","Empresa de gestión hotelera"];
export const CONTACT_ROLES=["Propietario/a o dirección","Gerencia general","Recepción y operaciones","Tecnología / sistemas","Revenue management","Consultoría","Ventas y marketing","Finanzas y administración","Otro"];
export const LANGUAGES=["Español","Português","English"];
export function demoDetails(v){
 if(v.intake_version!==2)return v.intake_version===undefined?[]:null;
 if(!BUSINESS_TYPES.includes(v.business_type)||!ORGANIZATIONS.includes(v.organization)||!CONTACT_ROLES.includes(v.contact_role)||!LANGUAGES.includes(v.language)||typeof v.country!=="string"||!/^([A-Z]{2})$/.test(v.country))return null;
 const place=v.place_id||"";
 if(typeof place!=="string"||place.length>255||!/^[A-Za-z0-9_-]*$/.test(place))return null;
 return ["Tipo de alojamiento: "+v.business_type,"Organización: "+v.organization,"País: "+v.country,"Cargo: "+v.contact_role,"Idioma: "+v.language,...(place?["Referencia Google Maps: "+place]:[])];
}
