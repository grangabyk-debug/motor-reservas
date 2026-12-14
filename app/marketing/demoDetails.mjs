// Customer-provided values only. Google place IDs are optional references, never verification of ownership.
export const BUSINESS_TYPES=["Hotel","Hostería o posada","Hostel","Cabañas o apart hotel","Alquiler vacacional","Otro alojamiento"];
export const ORGANIZATIONS=["Propiedad independiente","Parte de un grupo o cadena","Empresa de gestión hotelera"];
export const CONTACT_ROLES=["Propietario/a o dirección","Gerencia general","Recepción y operaciones","Tecnología / sistemas","Revenue management","Consultoría","Ventas y marketing","Finanzas y administración","Otro"];
export const LANGUAGES=["Español","Português","English"];
export function demoDetails(v){
 if(v.intake_version!==2)return v.intake_version===undefined?[]:null;
 if(!BUSINESS_TYPES.includes(v.business_type)||!ORGANIZATIONS.includes(v.organization)||!CONTACT_ROLES.includes(v.contact_role)||!LANGUAGES.includes(v.language)||typeof v.country!=="string"||!COUNTRIES.some(x=>x.code===v.country))return null;
 const place=v.place_id||"";
 if(typeof place!=="string"||place.length>255||!/^[A-Za-z0-9_-]*$/.test(place))return null;
 return ["Tipo de alojamiento: "+v.business_type,"Organización: "+v.organization,"País: "+COUNTRIES.find(x=>x.code===v.country).name+" ("+v.country+")","Cargo: "+v.contact_role,"Idioma: "+v.language,...(place?["Referencia Google Maps: "+place]:[])];
}

const regionNames=new Intl.DisplayNames(["es-AR"],{type:"region"});
export const COUNTRIES=Object.freeze(["AD","AE","AF","AG","AI","AL","AM","AO","AQ","AR","AS","AT","AU","AW","AX","AZ","BA","BB","BD","BE","BF","BG","BH","BI","BJ","BL","BM","BN","BO","BQ","BR","BS","BT","BV","BW","BY","BZ","CA","CC","CD","CF","CG","CH","CI","CK","CL","CM","CN","CO","CR","CU","CV","CW","CX","CY","CZ","DE","DJ","DK","DM","DO","DZ","EC","EE","EG","EH","ER","ES","ET","FI","FJ","FK","FM","FO","FR","GA","GB","GD","GE","GF","GG","GH","GI","GL","GM","GN","GP","GQ","GR","GS","GT","GU","GW","GY","HK","HM","HN","HR","HT","HU","ID","IE","IL","IM","IN","IO","IQ","IR","IS","IT","JE","JM","JO","JP","KE","KG","KH","KI","KM","KN","KP","KR","KW","KY","KZ","LA","LB","LC","LI","LK","LR","LS","LT","LU","LV","LY","MA","MC","MD","ME","MF","MG","MH","MK","ML","MM","MN","MO","MP","MQ","MR","MS","MT","MU","MV","MW","MX","MY","MZ","NA","NC","NE","NF","NG","NI","NL","NO","NP","NR","NU","NZ","OM","PA","PE","PF","PG","PH","PK","PL","PM","PN","PR","PS","PT","PW","PY","QA","RE","RO","RS","RU","RW","SA","SB","SC","SD","SE","SG","SH","SI","SJ","SK","SL","SM","SN","SO","SR","SS","ST","SV","SX","SY","SZ","TC","TD","TF","TG","TH","TJ","TK","TL","TM","TN","TO","TR","TT","TV","TW","TZ","UA","UG","UM","US","UY","UZ","VA","VC","VE","VG","VI","VN","VU","WF","WS","YE","YT","ZA","ZM","ZW"].map(code=>({code,name:regionNames.of(code)})).sort((a,b)=>a.name.localeCompare(b.name,"es")));

export function requestProfile(notes){
 const lines=String(notes||"").split("\n");
 const result={};for(const [label,key] of [["Tipo de alojamiento","business"],["Organización","organization"],["País","country"],["Cargo","role"],["Idioma","language"],["Referencia Google Maps","placeId"]]){
  const prefix=label+": ",line=lines.find(s=>s.startsWith(prefix));if(line)result[key]=line.slice(prefix.length)
 }
 if(result.placeId&&!/^[A-Za-z0-9_-]{1,255}$/.test(result.placeId))delete result.placeId;
 return result
}
