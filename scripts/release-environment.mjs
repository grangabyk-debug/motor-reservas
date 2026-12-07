// Never use commercial projects outside production. No secrets are printed.
export const PROD_HOST="kklvahycvojoktacpyiu.supabase.co";
export const OTHER_COMMERCIAL_HOST="wtcntclzcubkbtcsqkzc.supabase.co";
export function validateReleaseEnv(env){
  const stage=env.VERCEL_ENV||env.HL_ENVIRONMENT||"local";
  const branch=env.VERCEL_GIT_COMMIT_REF||"";
  let url;
  try{url=new URL(env.NEXT_PUBLIC_SUPABASE_URL)}catch{return "Falta una URL válida de Supabase."}
  if(!["http:","https:"].includes(url.protocol)||url.username||url.password)return "URL de Supabase no válida.";
  const host=url.hostname.toLowerCase().replace(/\.$/,"");
  if(env.NEXT_PUBLIC_HL_INTERNAL_QA==="1")return "QA compartido retirado: usar un entorno aislado.";
  if(stage==="production"){
    if(host!==PROD_HOST||url.protocol!=="https:")return "Producción requiere la base de producción verificada.";
    if(branch!=="main")return "Solo main puede producir una versión comercial.";
    return null;
  }
  if(!["local","development","preview"].includes(stage))return "Entorno desconocido.";
  if([PROD_HOST,OTHER_COMMERCIAL_HOST].includes(host))return "Bloqueado: pruebas no pueden usar bases comerciales.";
  if(!env.HL_TEST_SUPABASE_HOST||host!==env.HL_TEST_SUPABASE_HOST)return "Falta configurar y verificar el host exclusivo de pruebas.";
  if(stage!=="preview"&&!["localhost","127.0.0.1","[::1]","qa-build.invalid"].includes(host))return "Desarrollo local requiere una base local o un host ficticio de compilación.";
  return null;
}
