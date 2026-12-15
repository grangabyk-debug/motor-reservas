import{resolveGuestContact,withGuestContact}from"../../../../../lib/transactionalEmail/guestContact.mjs"
import{createClient}from"@supabase/supabase-js"
import{resolveHotelMail}from"../../../../../lib/transactionalEmail/hotelIdentityServer.mjs"
import{hotelLogoUrl}from"../../../../../lib/transactionalEmail/hotelIdentity.mjs"
import{brandedTextEmail}from"../../../../../lib/transactionalEmail/brand.mjs"
import{recordGuestEmail}from"../../../../../lib/transactionalEmail/guestQuota.mjs"
import{quoteToday,quoteStatus,validQuoteEmail}from"../../../../pms-next/features/quotes/quoteLifecycle.mjs"
import{buildQuoteText}from"../../../../pms-next/features/quotes/quoteMessage.mjs"
import{deliverQuoteEmail}from"./delivery.mjs"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export const maxDuration=40
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}})
const fail=(error,status)=>json({error},status)
const roles=["owner","manager","reception","admin","revenue","night_audit"]
const authOptions={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
export async function POST(request){
 try{
  const authorization=request.headers.get("authorization")
  if(!authorization?.startsWith("Bearer "))return fail("No estás autenticado.",401)
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if(!url||!key)return fail("Servicio de correo no disponible.",503)
  const client=createClient(url,key,{global:{headers:{Authorization:authorization}},auth:authOptions})
  const {data:{user},error:authError}=await client.auth.getUser()
  if(authError||!user)return fail("Sesión inválida.",401)
  const body=await request.json().catch(()=>null),pid=body?.property_id,qid=body?.quote_id,rid=body?.request_id
  if(![pid,qid,rid].every(uuid))return fail("Presupuesto inválido.",400)
  const [property,member]=await Promise.all([client.from("properties").select("id,name,city,owner_id").eq("id",pid).maybeSingle(),client.from("property_members").select("role").eq("property_id",pid).eq("user_id",user.id).maybeSingle()])
  if(property.error||!property.data||!(property.data.owner_id===user.id||(!member.error&&roles.includes(member.data?.role))))return fail("No tenés permiso para enviar presupuestos de este hotel.",403)
  const qr=await client.from("hotel_group_quotes").select("id,group_id,quote_number,status,valid_until,currency,total,terms").eq("property_id",pid).eq("id",qid).maybeSingle()
  if(qr.error||!qr.data)return fail("Presupuesto no encontrado.",404)
  const quote=qr.data
  const [g,l,s,h,e]=await Promise.all([
   client.from("hotel_groups").select("id,name,contact_name,contact_email,arrival_date,departure_date,estimated_pax").eq("property_id",pid).eq("id",quote.group_id).maybeSingle(),
   client.from("hotel_group_quote_lines").select("category,description,quantity,unit_price,total,metadata").eq("property_id",pid).eq("quote_id",qid).order("sort_order"),
   client.from("property_settings").select("settings").eq("property_id",pid).maybeSingle(),
   client.from("hotel_os_settings").select("hotel_name,operational_settings").eq("property_id",pid).maybeSingle(),
   client.from("hotel_booking_engines").select("property_id,enabled,logo_url,contact_email,contact_phone").eq("property_id",pid).maybeSingle()
  ])
  if([g,l,s,h,e].some(r=>r.error)||!g.data)return fail("No se pudo verificar el presupuesto y la configuración del hotel.",503)
  const group=g.data,cfg=s.data?.settings||{},today=quoteToday(cfg.preferences?.timezone)
  if(!group.arrival_date||!["draft","sent"].includes(quoteStatus(quote,today,group.arrival_date)))return fail("El presupuesto ya no está vigente o fue procesado.",409)
  const to=String(group.contact_email||"").trim();if(!validQuoteEmail(to))return fail("El presupuesto no tiene un email válido.",400)
  const secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,apiKey=process.env.RESEND_API_KEY,configuredFrom=process.env.HOTEL_EMAIL_FROM
  if(!secret||!apiKey||!configuredFrom||process.env.VERCEL_ENV==="preview")return fail("El proveedor de correo no está disponible en este entorno.",503)
  const admin=createClient(url,secret,{auth:authOptions}),hotel=h.data?.hotel_name||property.data.name||"Hotel",ops=h.data?.operational_settings||{}
  const sender=await resolveHotelMail({admin,secret,propertyId:pid,hotel,identity:cfg.guest_emails?.identity,configuredFrom,legacyReply:resolveGuestContact({settings:cfg,engine:e.data,replyTo:cfg.email?.reply_to||ops.email?.reply_to}).email})
  const subject=(hotel+" · Presupuesto "+quote.quote_number).replace(/[\r\n]+/g," ").slice(0,200)
  const text=buildQuoteText({quote,group,quoteLines:l.data||[],propertyName:hotel})
  const contact=resolveGuestContact({settings:cfg,engine:e.data,city:property.data.city,replyTo:sender.replyTo});
  const html=brandedTextEmail(hotel,text,{color:sender.color,logo:hotelLogoUrl(pid,e.data),contact})
  const result=await deliverQuoteEmail({apiKey,from:sender.from,to,subject,text:withGuestContact(text,contact),html,replyTo:sender.replyTo||contact.email,idempotencyKey:"hl-quote/"+pid+"/"+qid+"/"+rid,markSent:async()=>{const r=await client.rpc("hl_group_mark_quote_atomic",{p_property_id:pid,p_quote_id:qid,p_status:"sent"});return !r.error&&r.data?.status==="sent"},recordUsage:async id=>{if(!await recordGuestEmail(admin,pid,id))console.error("quote_email_usage_unreconciled")}})
  return json(result)
 }catch(error){return fail(error?.message||"No se pudo enviar el presupuesto.",502)}
}
