// Only the protected release/1.0 preview may use the existing two test hotels.
// Never authorize production, arbitrary previews, or real provider credentials.
export const QA_DISABLED="disabled-for-hl-qa";
export const QA_DISABLED_KEYS=Object.freeze(["CHANNEX_API_KEY","SUPABASE_SERVICE_ROLE_KEY","SUPABASE_SECRET_KEY","INSTAGRAM_ACCESS_TOKEN","INSTAGRAM_WEBHOOK_VERIFY_TOKEN","META_APP_SECRET","META_APP_ID"]);
export function sharedQaAllowed(env){
  return env.VERCEL_ENV==="preview"&&env.VERCEL_GIT_COMMIT_REF==="release/1.0"&&env.NEXT_PUBLIC_HL_INTERNAL_QA==="1"&&env.HL_PUBLIC_LAUNCH_ENABLED==="0"&&QA_DISABLED_KEYS.every(key=>env[key]===QA_DISABLED)&&["OPENAI_API_KEY","ANTHROPIC_API_KEY","RESEND_API_KEY","MERCADOPAGO_ACCESS_TOKEN","STRIPE_SECRET_KEY"].every(key=>!env[key]||env[key]===QA_DISABLED);
}
export function qaPathAllowed(path){
  return path==="/login"||path==="/pms-next"||path==="/manifest.webmanifest"||path==="/sw.js"||path==="/favicon.ico"||path==="/olivia-avatar.svg"||["/_next/","/icons/","/images/","/fonts/"].some(prefix=>path.startsWith(prefix));
}
