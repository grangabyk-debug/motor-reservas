import {LAUNCH_PLAN} from "../../../pms-next/core/releaseProfile.mjs";
import {BASE_TIERS,baseTierFor} from "../../../marketing/planQuote.mjs";
const clean=(v,fallback="")=>typeof v==="string"?v.trim():fallback;
const numeric=v=>typeof v==="number"?v:typeof v==="string"&&v.trim()!==""?Number(v):NaN;
const empty=v=>v==null||typeof v==="string"&&!v.trim();
const error=message=>({error:message});
export function validateOnboardClient(body){
 if(!body||typeof body!=="object"||Array.isArray(body))return error("El formulario no es válido.");
 const propertyName=clean(body.propertyName),ownerEmail=clean(body.ownerEmail).toLowerCase(),ownerName=clean(body.ownerName),city=clean(body.city),notes=clean(body.notes)||null;
 if(!propertyName||!ownerEmail)return error("Nombre del alojamiento y email del propietario son obligatorios.");
 if(ownerEmail.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail))return error("El email del propietario no es válido.");
 if(propertyName.length>200||ownerName.length>200||city.length>200||(notes?.length||0)>4000)return error("Uno de los campos supera el largo permitido.");
 const planCode=clean(body.planCode,"base").toLowerCase()||"base",billingCycle=clean(body.billingCycle,"monthly").toLowerCase()||"monthly",priceCurrency=clean(body.priceCurrency,"ARS").toUpperCase()||"ARS";
 if(!["base","essential","pro","total","custom"].includes(planCode))return error("Plan inválido.");
 if(!["monthly","annual"].includes(billingCycle))return error("Ciclo de facturación inválido.");
 if(!["ARS","USD","EUR"].includes(priceCurrency))return error("Moneda inválida.");
 const launch=planCode===LAUNCH_PLAN.code;
 const roomLimit=empty(body.roomLimit)?(launch?LAUNCH_PLAN.roomLimit:null):numeric(body.roomLimit);
 if(launch&&!BASE_TIERS.some(([limit])=>limit===roomLimit))return error("Elegí un tramo de habitaciones Base válido.");
 if(roomLimit!=null&&(!Number.isSafeInteger(roomLimit)||roomLimit<1))return error("El límite de habitaciones debe ser un número entero mayor a cero.");
 const priceAmount=empty(body.priceAmount)?(launch?baseTierFor(roomLimit)?.[1]:null):numeric(body.priceAmount);
 if(priceAmount!=null&&(!Number.isFinite(priceAmount)||priceAmount<0||priceAmount>999999999999||Math.abs(priceAmount*100-Math.round(priceAmount*100))>0.0001))return error("El precio no es válido.");
 const trialDays=empty(body.trialDays)?(launch?LAUNCH_PLAN.trialDays:0):numeric(body.trialDays);
 if(!Number.isSafeInteger(trialDays)||trialDays<0||trialDays>90||(launch&&trialDays!==0&&trialDays!==LAUNCH_PLAN.trialDays))return error(launch?"La prueba de Habitación Llena debe ser de 14 días o estar deshabilitada.":"El período de prueba debe ser de 0 a 90 días.");
 if(!launch&&body.modules!=null&&(!Array.isArray(body.modules)||body.modules.length>100||body.modules.some(v=>typeof v!=="string"||!(/^[a-z][a-z0-9_]{0,63}$/).test(v.trim()))))return error("Módulos inválidos.");
 const modules=launch?[...LAUNCH_PLAN.modules]:Array.isArray(body.modules)?[...new Set(body.modules.map(v=>v.trim()))]:null;
 const tier=roomLimit==null?null:roomLimit<=10?"1-10":roomLimit<=25?"11-25":roomLimit<=50?"26-50":roomLimit<=100?"51-100":roomLimit<=200?"101-200":"201+";
 return {value:{propertyName,city,ownerName,ownerEmail,planCode,billingCycle,roomTier:tier,priceCurrency,notes,roomLimit,priceAmount,trialDays,modules}};
}
