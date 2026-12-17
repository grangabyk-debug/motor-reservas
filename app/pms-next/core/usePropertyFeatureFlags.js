"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../lib/supabase"
import{FEATURE_DEFAULTS,resolveFeatureFlags}from"./featureFlags"
import{resolveCommercial}from"./releaseProfile.mjs"

const locked={...FEATURE_DEFAULTS,guest_requests:false,__commercialReady:false,__modules:{}};
const empty={propertyId:null,flags:locked,settings:{},commercial:null,status:"loading"};
export default function usePropertyFeatureFlags(propertyId){
  const[state,setState]=useState(empty);
  useEffect(()=>{
    if(!propertyId)return;
    let cancelled=false,sequence=0;
    async function load(){
      const request=++sequence;
      try{
        const[settingsResult,commercialResult]=await Promise.all([
          supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle(),
          supabase.rpc("hl_property_subscription_snapshot",{p_property_id:propertyId})
        ]);
        if(cancelled||request!==sequence)return;
        const access=resolveCommercial(commercialResult.data);
        if(commercialResult.error||!access)throw Error("No se pudieron verificar los permisos de esta propiedad.");
        if(access.modules.core_pms!==true){if(access.subscription&&["past_due","grace","trialing","canceled","inactive"].includes(access.subscription.status)){setState({...empty,propertyId,commercial:{subscription:access.subscription},status:"billing_restricted"});return}throw Error("No se pudieron verificar los permisos de esta propiedad.")}
        if(settingsResult.error)throw Error("No se pudieron verificar los permisos de esta propiedad.");
        const settings=settingsResult.data?.settings||{};
        const flags={...resolveFeatureFlags(settings),__commercialReady:true,__hiddenAreas:Array.isArray(settings.hidden_base_areas)?settings.hidden_base_areas:[],__launchProfile:access.launch,__modules:access.modules,__subscription:access.subscription};
        // Feature-level switches remain separate from commercial entitlements.
        const featureModules={guest_requests:"core_pms",outbound_inbox:"guest_crm",suppliers:"purchasing",smart_access:"keys_access",smart_devices:"keys_access",utility_meters:"maintenance",telephony:"automations",restaging:"maintenance"};
        for(const key of Object.keys(FEATURE_DEFAULTS))flags[key]=access.modules[featureModules[key]]===true&&flags[key]===true;
        setState(previous=>{const next={propertyId,flags,settings,commercial:commercialResult.data,status:"ready"};return previous.propertyId===propertyId&&previous.status==="ready"&&JSON.stringify(previous.flags)===JSON.stringify(flags)&&JSON.stringify(previous.settings)===JSON.stringify(settings)&&JSON.stringify(previous.commercial)===JSON.stringify(commercialResult.data)?previous:next});
      }catch{
        if(!cancelled&&request===sequence)setState({...empty,propertyId,status:"error"});
      }
    }
    const refresh=()=>load(),visible=()=>{if(document.visibilityState==="visible")load()};
    load();
    window.addEventListener("hl:property-settings-updated",refresh);
    window.addEventListener("hl:subscription-updated",refresh);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",visible);
    return()=>{cancelled=true;window.removeEventListener("hl:property-settings-updated",refresh);window.removeEventListener("hl:subscription-updated",refresh);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",visible)};
  },[propertyId]);
  const current=state.propertyId===propertyId?state:{...empty,status:propertyId?"loading":"idle"};
  return {...current,enabled:key=>current.flags[key]===true,hasModule:key=>current.flags.__modules[key]===true};
}
