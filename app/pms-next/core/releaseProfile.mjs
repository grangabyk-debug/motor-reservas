// Perfil comercial: la autorización del servidor y los adicionales asignados determinan el acceso.
export const RELEASE_VERSION="1.0.0";
export const LAUNCH_PLAN=Object.freeze({code:"base",label:"Habitación Llena",currency:"ARS",monthlyPrice:79900,roomLimit:15,trialDays:14,modules:Object.freeze(["core_pms","finance","housekeeping","maintenance","purchasing","groups"])});
export const LAUNCH_VIEWS=Object.freeze(["dashboard","planning","reservations","quotes","groups","messages","requests","dailycontrol","tasks","maintenance","inventory","guests","dailycash","finance","housekeeping","rates","reports","receptionreports","audit","staff","settings","onboarding","help","support","subscription","services","integrations","portfolio"]);
export const LAUNCH_FINANCE_TABS=Object.freeze(["cash","dashboard","payments","expenses"]);
export function isLaunchSubscription(subscription){return subscription?.plan_code===LAUNCH_PLAN.code;}
export function launchSubscriptionActive(subscription,now=Date.now()){
  if(subscription?.status==="active")return true;
  const end=subscription?.status==="trialing"?subscription.trial_ends_at:subscription?.status==="grace"?subscription.grace_ends_at:null;
  return Boolean(end)&&Number.isFinite(Date.parse(end))&&Date.parse(end)>now;
}
export function moduleAllowed(snapshot,code){
  if(["automations","keys_access"].includes(code))return false;
  if(!snapshot||snapshot.error||snapshot.resolved_modules?.[code]!==true)return false;
  if(snapshot.subscription&&!launchSubscriptionActive(snapshot.subscription))return false;
  if(["booking_engine","website_booking"].includes(code)&&(!isLaunchSubscription(snapshot.subscription)||snapshot.resolved_modules.core_pms!==true))return false;
  if(LAUNCH_PLAN.modules.includes(code))return true;
  // Base and legacy properties only receive explicit extras, never legacy wildcard access.
  if(!snapshot.subscription||isLaunchSubscription(snapshot.subscription)){
    const rows=Array.isArray(snapshot.entitlements)?snapshot.entitlements.filter(e=>e.feature_code===code):[];
    rows.sort((a,b)=>String(b.updated_at||"").localeCompare(String(a.updated_at||"")));
    return rows[0]?.enabled===true;
  }
  return true;
}
export function resolveCommercial(snapshot){
  if(!snapshot||snapshot.error||!snapshot.resolved_modules||typeof snapshot.resolved_modules!=="object"||Array.isArray(snapshot.resolved_modules))return null;
  const launch=isLaunchSubscription(snapshot.subscription);
  const modules=Object.fromEntries(Object.keys(snapshot.resolved_modules).map(code=>[code,moduleAllowed(snapshot,code)]));
  if(modules.core_pms===true)for(const code of ["maintenance","purchasing","groups"])modules[code]=true;
  return {launch,modules,subscription:snapshot.subscription||null};
}
export function launchViewAllowed(view,flags){
  if(flags?.__commercialReady!==true)return false;
  return LAUNCH_VIEWS.includes(view)||flags.__allowedOptionalViews?.includes(view)===true;
}
