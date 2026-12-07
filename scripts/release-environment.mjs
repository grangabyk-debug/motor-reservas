// No imprime claves ni URL completas. Se ejecuta antes de compilar.
export const PROD_HOST="kklvahycvojoktacpyiu.supabase.co";
import{sharedQaAllowed}from"../lib/internalQa.mjs";
export function validateReleaseEnv(env){
  const stage=env.VERCEL_ENV||env.HL_ENVIRONMENT||"local";
  const branch=env.VERCEL_GIT_COMMIT_REF||"";
  let host;
  try{host=new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname}catch{return "Falta una URL válida de Supabase."}
  if(env.NEXT_PUBLIC_HL_INTERNAL_QA==="1")return host===PROD_HOST&&sharedQaAllowed(env)?null:"QA compartido requiere rama, entorno y credenciales externas desactivadas.";
  if(stage==="production"){
    if(host!==PROD_HOST)return "Producción requiere la base de producción verificada.";
    if(branch!=="main")return "Solo main puede producir una versión comercial.";
    return null;
  }
  if(host===PROD_HOST)return "Bloqueado: desarrollo/pruebas no pueden usar producción.";
  if(!env.HL_TEST_SUPABASE_HOST||host!==env.HL_TEST_SUPABASE_HOST)return "Falta configurar y verificar el host exclusivo de pruebas.";
  return null;
}
