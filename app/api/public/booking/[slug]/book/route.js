import{resolveGuestContact,withGuestContact}from"../../../../../../lib/transactionalEmail/guestContact.mjs"
import{recordGuestEmail}from"../../../../../../lib/transactionalEmail/guestQuota.mjs"
import{resolveHotelMail}from"../../../../../../lib/transactionalEmail/hotelIdentityServer.mjs"
import{hotelLogoUrl}from"../../../../../../lib/transactionalEmail/hotelIdentity.mjs"
import{brandedTextEmail}from"../../../../../../lib/transactionalEmail/brand.mjs"
import{createHash}from"node:crypto"
import{createClient}from"@supabase/supabase-js"
import{validChildAges}from"../../../../../../lib/publicBookingParty.mjs"
import{bookingContactIssues,bookingQuotePayload}from"../../../../../../lib/publicBookingValidation.mjs"

function publicClient(){const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;if(!url||!key)throw new Error("Motor de reservas sin configuración de servidor.");return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})}
function bookingServerClient(){const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!key)throw new Error("Motor de reservas sin configuración de servidor.");return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})}
const text=(value,max)=>String(value||"").trim().slice(0,max)
function clientKey(request){const ip=(request.headers.get("x-forwarded-for")||request.headers.get("x-real-ip")||"unknown").split(",")[0].trim(),agent=request.headers.get("user-agent")||"";return createHash("sha256").update(`${ip}|${agent}`).digest("hex").slice(0,48)}
function money(value,currency="ARS"){try{return new Intl.NumberFormat("es-AR",{style:"currency",currency,maximumFractionDigits:2}).format(Number(value)||0)}catch{return `${currency} ${Number(value)||0}`}}
const count=value=>Math.min(8,Math.max(0,Number(value)||0))
const cleanRooming=value=>({matrimonial:count(value?.matrimonial),individual:count(value?.individual)})
const roomingLabel=value=>{const rooming=cleanRooming(value),parts=[];if(rooming.matrimonial)parts.push(`${rooming.matrimonial} matrimonial${rooming.matrimonial===1?"":"es"}`);if(rooming.individual)parts.push(`${rooming.individual} individual${rooming.individual===1?"":"es"}`);return parts.join(" + ")||"Sin preferencia"}
function chargeText(rule,currency="ARS"){const type=rule?.charge_type||"none",value=Math.max(0,Number(rule?.value)||0);if(type==="fixed")return money(value,currency);if(type==="percent")return`${value}% del total`;if(type==="nights")return`${value} noche${value===1?"":"s"}`;return"Sin cargo"}
function policyLines(policy,currency="ARS"){if(!policy||typeof policy!=="object"||!Object.keys(policy).length)return["Política de cancelación: consultar con el hotel."];const lines=[`Política de cancelación: ${policy.name||policy.code||"Política asignada"}`];if(policy.description)lines.push(policy.description);const rules=Array.isArray(policy.cancellation_rules)?[...policy.cancellation_rules].sort((a,b)=>Number(b.min_days_before||0)-Number(a.min_days_before||0)):[];for(const rule of rules){const days=Math.max(0,Number(rule.min_days_before)||0);lines.push(days>0?`- Con ${days} día${days===1?"":"s"} o más antes del check-in: ${chargeText(rule,policy.currency||currency)}.`:`- Cancelación tardía: ${chargeText(rule,policy.currency||currency)}.`)}lines.push(`- No Show: ${chargeText(policy.no_show_rule,policy.currency||currency)}.`,`- Checkout anticipado: ${chargeText(policy.early_checkout_rule,policy.currency||currency)}.`);if(policy.prepayment_required)lines.push(`- Pago anticipado / seña: ${Math.max(0,Number(policy.prepayment_percent)||0)}%.`);return lines}
async function sendConfirmation(client,slug,payload,booking,baseUrl){
  if(!process.env.RESEND_API_KEY||!process.env.HOTEL_EMAIL_FROM||!payload.email||booking?.idempotent_replay)return false
  try{
    const{data:config,error}=await client.rpc("hl_public_booking_config",{p_slug:slug});if(error)throw error
    const hotel=config?.name||"Hotel",subject=booking.bookings?.length>1?hotel+' · Confirmación de '+booking.bookings.length+' habitaciones · '+booking.reference:`${hotel} · Reserva ${booking.numero_reserva||booking.id}`,currency=booking.currency||config?.currency||"ARS",nights=Math.max(1,Number(booking.nights)||1),nightly=Number(booking.total||0)/nights
    const lines=[`Hola ${payload.name},`,``,`Tu reserva en ${hotel} quedó confirmada.`,``,`Número de reserva: ${booking.numero_reserva||booking.id}`,`Entrada: ${booking.check_in||payload.check_in}`,`Salida: ${booking.check_out||payload.check_out}`,`Noches: ${nights}`,`Pasajeros: ${payload.guests||1}`,`Tipo de habitación: ${(booking.room_type||payload.room_type)+(booking.unit_name?" · "+booking.unit_name:"")}`,`Camas / rooming: ${roomingLabel(booking.rooming||payload.rooming)}`]
    if(booking?.voucher){lines.push(`Voucher: ${booking.voucher.name||booking.voucher.slug}`,`Subtotal: ${money(booking.subtotal,currency)}`,`Impuestos: ${money(booking.tax_amount,currency)}`,`Total voucher: ${money(booking.total,currency)}`);if(booking.voucher.commercial_conditions)lines.push(`Condiciones del voucher: ${booking.voucher.commercial_conditions}`)}else{lines.push(`Tarifa promedio por noche: ${money(nightly,currency)}`,`Total: ${money(booking.total,currency)}`)}
    if(booking.rate_plan_name)lines.push("Plan tarifario: "+booking.rate_plan_name);lines.push("",...policyLines(booking.cancellation_policy||config?.default_cancellation_policy,currency))
    if(baseUrl&&booking?.manage_token)lines.push("",`Ver o gestionar la reserva: ${baseUrl}/book/${encodeURIComponent(slug)}/manage/${booking.manage_token}`)
    if(booking.bookings?.length>1){
      lines.splice(3)
      lines.push("Referencia: "+booking.reference,"Entrada: "+booking.check_in,"Salida: "+booking.check_out)
      for(const unit of booking.bookings){
        lines.push("",unit.room_type+(unit.unit_name?" · "+unit.unit_name:"")+" · Reserva "+unit.numero_reserva,
          "Huéspedes: "+unit.guests,"Camas: "+roomingLabel(unit.rooming),unit.rate_plan_name||"Tarifa estándar",
          "Importe: "+money(unit.total,currency),...policyLines(unit.cancellation_policy,currency))
        if(baseUrl&&unit.manage_token)lines.push(baseUrl+"/book/"+encodeURIComponent(slug)+"/manage/"+unit.manage_token)
      }
      lines.push("","Total de la estadía: "+money(booking.total,currency))
    }
    const admin=bookingServerClient(),propertyId=booking.property_id;const [set,engine,profile]=await Promise.all([admin.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle(),admin.from("hotel_booking_engines").select("property_id,enabled,logo_url,contact_email,contact_phone").eq("property_id",propertyId).eq("slug",slug.toLowerCase()).eq("enabled",true).maybeSingle(),admin.from("properties").select("city").eq("id",propertyId).maybeSingle()]);if(set.error||engine.error||!engine.data)return false;const sender=await resolveHotelMail({admin,secret:process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,propertyId,hotel,identity:set.data?.settings?.guest_emails?.identity,configuredFrom:process.env.HOTEL_EMAIL_FROM,legacyReply:resolveGuestContact({settings:set.data?.settings,engine:engine.data,replyTo:config?.contact_email}).email});
    const contact=resolveGuestContact({settings:set.data?.settings,engine:engine.data,city:profile.data?.city,replyTo:sender.replyTo});
    const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({from:sender.from,to:[payload.email],subject,text:withGuestContact(lines.join("\n"),contact),html:brandedTextEmail(hotel,lines.join("\n"),{color:sender.color,logo:hotelLogoUrl(propertyId,engine.data),contact}),reply_to:sender.replyTo||contact.email||undefined})})
    if(response.ok){const result=await response.json().catch(()=>({}));if(!await recordGuestEmail(admin,propertyId,result?.id))console.error("guest_email_usage_unreconciled")}
    return response.ok
  }catch(error){console.error("booking confirmation email",error);return false}
}

export async function POST(request,{params}){
  try{
    const{slug}=await params,raw=await request.json().catch(()=>null);if(!raw)return Response.json({error:"Solicitud inválida."},{status:400})
    const issues=bookingContactIssues(raw)
    if(Array.isArray(raw.items)&&!String(raw.phone||"").trim())delete issues.phone
    if(Object.keys(issues).length)return Response.json({error:"Completá los datos obligatorios del titular.",fields:issues},{status:400});if(!Array.isArray(raw.items)&&raw.accepted_terms!==true)return Response.json({error:"Debés aceptar las condiciones de la reserva."},{status:400});const guests=Number(raw.guests);if(!Number.isInteger(guests)||guests<1||guests>20)return Response.json({error:"La cantidad de huéspedes no es válida."},{status:400});
    const payload={accepted_terms:raw.accepted_terms===true,check_in:text(raw.check_in,10),check_out:text(raw.check_out,10),guests,name:text(raw.name,160),email:text(raw.email,180),phone:text(raw.phone,80),rooming:cleanRooming(raw.rooming),bed_layout_unspecified:raw.bed_layout_unspecified===true,room_type:text(raw.room_type,120),request_id:text(raw.request_id,120),voucher_slug:text(raw.voucher_slug,120).toLowerCase(),rate_plan_id:text(raw.rate_plan_id,36),promo_code:text(raw.promo_code,40).toUpperCase(),expected_plan_policy:raw.expected_plan_policy&&typeof raw.expected_plan_policy==="object"&&!Array.isArray(raw.expected_plan_policy)?raw.expected_plan_policy:null}
    if(!payload.name||!payload.room_type||!payload.email)return Response.json({error:"Faltan datos para confirmar la reserva."},{status:400})
    const hasQuote=Object.hasOwn(raw,"expected_total")||Object.hasOwn(raw,"expected_currency"),quote=hasQuote?bookingQuotePayload({total:raw.expected_total},raw.expected_currency):null;if(hasQuote&&!quote)return Response.json({error:"Volvé a consultar el precio final de la estadía."},{status:400});if(quote)Object.assign(payload,quote);if(payload.rate_plan_id&&!quote)return Response.json({error:"Volvé a consultar el precio final del plan."},{status:400});
    const batch=Array.isArray(raw.items)
    if(batch){
      if(!raw.items.length||raw.items.length>10||!/^[-a-zA-Z0-9_]{16,120}$/.test(payload.request_id)||payload.voucher_slug)return Response.json({error:"Revisá las habitaciones seleccionadas."},{status:400})
      const lines=[]
      for(const room of raw.items){
        const q=bookingQuotePayload({total:room?.expected_total},room?.expected_currency)
        if(!q||q.expected_currency!==payload.expected_currency||!Number.isInteger(room.guests)||room.guests<1||room.guests>20||
           !Number.isInteger(room.children)||room.children<0||room.children>=room.guests||!text(room.room_type,120))return Response.json({error:"Revisá la ocupación y las tarifas de cada habitación."},{status:400})
        if(room.child_ages_months!==undefined&&!validChildAges(room.child_ages_months,room.children))return Response.json({error:"Revisá las edades de los menores."},{status:400})
        if(room.unit_id!=null&&room.unit_id!==""&&!/^[0-9]{1,19}$/.test(String(room.unit_id)))return Response.json({error:"Unidad inválida."},{status:400})
        lines.push({...q,unit_id:String(room.unit_id||""),room_type:text(room.room_type,120),guests:room.guests,children:room.children,...(room.child_ages_months!==undefined?{child_ages_months:room.child_ages_months}:{}),
          rooming:cleanRooming(room.rooming),bed_layout_unspecified:room.bed_layout_unspecified===true,
          rate_plan_id:text(room.rate_plan_id,36),expected_plan_policy:room.expected_plan_policy||null})
      }
      Object.assign(payload,{items:lines,firstName:text(raw.firstName,80),lastName:text(raw.lastName,80),nationality:text(raw.nationality,70),gender:text(raw.gender,50),taxId:text(raw.taxId,40),companyTax:text(raw.companyTax,40),arrival:text(raw.arrival,5),company:text(raw.company,100).replace(/[\r\n]/g," "),requests:text(raw.requests,400)})
    }
    const client=publicClient(),session=clientKey(request),limit=await client.rpc("hl_public_booking_rate_limit",{p_slug:slug,p_client_key:`book:${session}`,p_limit:12,p_window_minutes:15});if(limit.error)throw limit.error
    if(limit.data!==true)return Response.json({error:"Se realizaron demasiados intentos de reserva. Esperá unos minutos y volvé a intentar."},{status:429,headers:{"Retry-After":"300","Cache-Control":"no-store"}})
    await client.rpc("hl_public_web_event",{p_slug:slug,p_event:"booking_start",p_source:"engine",p_session:session,p_metadata:{room_type:payload.room_type}})
    const{data,error}=await bookingServerClient().rpc(batch?"hl_booking_checkout":quote?"hl_public_booking_create_checked":"hl_public_booking_create_validated",{p_slug:slug,p_payload:payload});if(error)throw error
    if(!data?.idempotent_replay)await client.rpc("hl_public_web_event",{p_slug:slug,p_event:"booking_confirmed",p_source:"engine",p_session:session,p_metadata:{room_type:payload.room_type}})
    const confirmed=batch?{...data.bookings[0],...data}:data
    const email_sent=await sendConfirmation(client,slug,payload,confirmed,new URL(request.url).origin)
    return Response.json({...confirmed,email_sent},{status:data?.idempotent_replay?200:201,headers:{"Cache-Control":"no-store"}})
  }catch(error){
    console.error("public booking create",error?.code||"failed")
    const message=String(error?.message||"")
    if(message.includes("HL_ARRIVAL_BLOCKED"))return Response.json({error:"Seleccioná otro horario de llegada."},{status:409})
    if(message.includes("HL_UNIT_REQUIRED")||message.includes("acaba de dejar"))return Response.json({code:"UNIT_CHANGED",error:"Cambió la disponibilidad. Volvé a elegir habitación. No se confirmó ninguna unidad."},{status:409})
    if(message.includes("HL_CART_REUSED"))return Response.json({error:"Esta solicitud ya se procesó. Revisá tu correo antes de volver a reservar."},{status:409})
    if(message.includes("HL_CHILD_")||message.includes("HL_CART_OCCUPANCY"))return Response.json({error:"Revisá la cantidad de adultos y menores por habitación."},{status:409})
    if(message.includes("HL_CART_"))return Response.json({error:"Revisá las cantidades y la ocupación. No se confirmó ninguna habitación."},{status:409})
    if(message.includes("HL_BOOKING_PRICE_CHANGED"))return Response.json({code:"PRICE_CHANGED",error:"El precio cambió antes de confirmar. Consultá nuevamente la disponibilidad y aceptá el nuevo importe. No se creó la reserva."},{status:409,headers:{"Cache-Control":"no-store"}})
    const publicMessage=message.includes("pago anticipado")?"El pago anticipado todavía no está disponible. Contactá al hotel.":message.includes("datos obligatorios")||message.includes("condiciones de la reserva")?message:message.includes("voucher está agotado")?"Ese voucher se agotó.":message.includes("inventario de voucher")?"No queda disponibilidad del voucher para esa fecha.":message.includes("fuera de la vigencia")?"Las fechas elegidas están fuera de la vigencia del voucher.":message.includes("requiere")&&message.includes("noche")?message:message.includes("acaba de dejar")?"Ese tipo de habitación acaba de agotarse. Volvé a buscar disponibilidad.":message.includes("capacidad")?"La habitación no admite esa cantidad de huéspedes.":"No se pudo confirmar la reserva. Volvé a buscar disponibilidad."
    return Response.json({error:publicMessage},{status:409,headers:{"Cache-Control":"no-store"}})
  }
}
