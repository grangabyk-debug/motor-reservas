import {propertyRoute} from "./propertyPaths.mjs"
const DEFAULT_PATH="/pms-next";
const allowed=new Set([DEFAULT_PATH,"/pms-admin","/pms-admin/nuevo","/pms-admin/solicitudes","/pms-admin/correos"]);
export function safePmsNext(value,fallback=DEFAULT_PATH){
  if(typeof value!=="string"||!value.startsWith("/")||value.startsWith("//")||/[\\\x00-\x20\x7f]/.test(value))return fallback;
  try{
    const target=new URL(value,"https://pms.local.invalid");
    if(target.origin!=="https://pms.local.invalid"||(!allowed.has(target.pathname)&&!propertyRoute(target.pathname)))return fallback;
    return target.pathname+target.search+target.hash;
  }catch{return fallback}
}
