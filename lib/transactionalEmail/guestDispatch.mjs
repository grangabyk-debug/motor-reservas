import{normalizeGuestEmails,renderGuestEmail}from"../../app/pms-next/core/guestEmails.mjs"
import{launchSubscriptionActive}from"../../app/pms-next/core/releaseProfile.mjs"
import{resolveHotelMail}from"./hotelIdentityServer.mjs"
import{hotelLogoUrl,validPropertyId,cleanEmail}from"./hotelIdentity.mjs"
import{brandedTextEmail}from"./brand.mjs"
const localDate=v=>{const d=new Date(v);if(!Number.isFinite(d.getTime()))return "";const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d);const get=k=>parts.find(p=>p.type===k)?.value;return get("year")+"-"+get("month")+"-"+get("day")}
const shift=(d,n)=>new Date(Date.parse(d+"T12:00:00Z")+n*86400000).toISOString().slice(0,10)
const validTime=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))
export function dueGuestKinds({reservation:r,settings,now=new Date()}){
 const cfg=normalizeGuestEmails(settings||{}),auto=settings?.automation
 if(auto?.enabled!==true||!validTime(auto.activation_at)||Date.parse(auto.activation_at)>+now||!r||r.no_show||!cleanEmail(r.email_huesped))return []
 const today=localDate(now);if(!today)return []
 const since=Date.parse(auto.activation_at),created=Date.parse(r.created_at),checkout=Date.parse(r.checkout_real_at),result=[]
 if(cfg.templates.confirmation.enabled&&r.estado==="confirmada"&&created>=since&&localDate(r.created_at)===today&&!r.email_resumen_enviado_at&&String(r.canal_reserva||"").trim().toLowerCase()!=="motor web")result.push("confirmation")
 if(cfg.templates.arrival.enabled&&r.estado==="confirmada"&&r.fecha_entrada===shift(today,1))result.push("arrival")
 if(cfg.templates.thanks.enabled&&r.estado==="finalizada"&&checkout>=since&&localDate(r.checkout_real_at)===shift(today,-1))result.push("thanks")
 return result
}
export function dispatchPilotAllowed(env,propertyId){
 return env.HL_GUEST_EMAIL_AUTOMATION_ENABLED==="true"&&validPropertyId(propertyId)&&String(env.HL_GUEST_EMAIL_PILOT_PROPERTY||"")===propertyId&&!!env.RESEND_API_KEY&&!!env.HOTEL_EMAIL_FROM
}
const reservationFields="id,property_id,numero_reserva,nombre_huesped,email_huesped,fecha_entrada,fecha_salida,created_at,checkout_real_at,estado,no_show,canal_reserva,email_resumen_enviado_at,precio_total,moneda,cancellation_policy_snapshot"
async function context(admin,propertyId,reservationId){
 const [r,p,s,sub,control,engine]=await Promise.all([
 admin.from("reservas").select(reservationFields).eq("property_id",propertyId).eq("id",reservationId).maybeSingle(),
 admin.from("properties").select("name").eq("id",propertyId).maybeSingle(),
 admin.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle(),
 admin.from("hotel_subscriptions").select("status,trial_ends_at,grace_ends_at").eq("property_id",propertyId).maybeSingle(),
 admin.from("platform_property_controls").select("account_enabled,maintenance_mode").eq("property_id",propertyId).maybeSingle(),
 admin.from("hotel_booking_engines").select("property_id,enabled,logo_url").eq("property_id",propertyId).maybeSingle()])
 if([r,p,s,sub,control,engine].some(x=>x.error))throw Error("dispatch_context_failed")
 if(!r.data||!p.data||!sub.data||!launchSubscriptionActive(sub.data)||control.data?.account_enabled===false||control.data?.maintenance_mode===true)return null
 return {reservation:r.data,hotel:p.data.name||"Hotel",settings:s.data?.settings?.guest_emails||{},engine:engine.data}
}
// No route or cron invokes this candidate. Explicit pilot plus property opt-in required.
export async function dispatchGuestEmail({admin,propertyId,reservationId,kind,env,fetcher=fetch}){
 if(!dispatchPilotAllowed(env,propertyId))return{status:"disabled"}
 const c=await context(admin,propertyId,reservationId)
 if(!c||!dueGuestKinds(c).includes(kind))return{status:"not_due"}
 const {data:job,error}=await admin.rpc("hl_guest_email_claim",{p_property_id:propertyId,p_reservation_id:reservationId,p_kind:kind})
 if(error)throw Error("dispatch_claim_failed")
 if(!job)return{status:"duplicate"}
 const finish=async(state,providerId=null)=>{const result=await admin.rpc("hl_guest_email_finish",{p_property_id:propertyId,p_job_id:job,p_state:state,p_provider_id:providerId});if(result.error||result.data!==true)throw Error("dispatch_finish_failed");return{status:state}}
 let outcome="uncertain",providerId=null
 try{
 const latest=await context(admin,propertyId,reservationId)
 if(!latest||!dueGuestKinds(latest).includes(kind))return await finish("skipped")
 const {reservation:r,hotel,settings,engine}=latest
 const sender=await resolveHotelMail({admin,secret:env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY,propertyId,hotel,identity:settings.identity,configuredFrom:env.HOTEL_EMAIL_FROM})
 if(!sender.replyTo)return await finish("skipped")
 const total=new Intl.NumberFormat("es-AR",{style:"currency",currency:r.moneda||"ARS"}).format(Number(r.precio_total)||0)
 const message=renderGuestEmail(kind,settings,{hotel,guest:r.nombre_huesped,reservation:r.numero_reserva||r.id,arrival:r.fecha_entrada,departure:r.fecha_salida,total,conditions:r.cancellation_policy_snapshot?.description})
 const response=await fetcher("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"hl-guest-dispatch/"+job},body:JSON.stringify({from:sender.from,to:[r.email_huesped],subject:message.subject,text:message.text,html:brandedTextEmail(hotel,message.text,{color:sender.color,logo:hotelLogoUrl(propertyId,engine)}),reply_to:sender.replyTo}),signal:AbortSignal.timeout(10000)})
 if(!response.ok){outcome=response.status>=400&&response.status<500&&response.status!==408&&response.status!==429?"rejected":"uncertain"}else{const j=await response.json();if(validPropertyId(j.id)){outcome="accepted";providerId=j.id}}
 }catch{outcome="uncertain"}
 // No automatic retry of an ambiguous provider result; requires reconciliation.
 return finish(outcome,providerId)
}
