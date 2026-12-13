import{brandedTextEmail}from"../../../../lib/transactionalEmail/brand.mjs"
import{NextResponse}from"next/server"
import{createClient}from"@supabase/supabase-js"

export async function POST(request){
  try{
    const authorization=request.headers.get("authorization")
    if(!authorization?.startsWith("Bearer "))return NextResponse.json({error:"No estás autenticado."},{status:401})
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    if(!url||!key)return NextResponse.json({error:"Falta configuración del servidor."},{status:500})
    const client=createClient(url,key,{global:{headers:{Authorization:authorization}},auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}})
    const{data:{user},error:userError}=await client.auth.getUser();if(userError||!user)return NextResponse.json({error:"Sesión inválida."},{status:401})
    const body=await request.json().catch(()=>null),propertyId=String(body?.propertyId||""),threadId=String(body?.threadId||""),messageId=String(body?.messageId||"")
    if(!propertyId||!threadId||!messageId)return NextResponse.json({error:"Faltan datos del mensaje."},{status:400})
    const[{data:thread,error:threadError},{data:message,error:messageError},{data:property,error:propertyError}]=await Promise.all([
      client.from("hotel_support_threads").select("id,property_id,subject,priority").eq("id",threadId).eq("property_id",propertyId).single(),
      client.from("hotel_support_messages").select("id,thread_id,property_id,body,sender_kind,sender_user_id,created_at").eq("id",messageId).eq("thread_id",threadId).eq("property_id",propertyId).single(),
      client.from("properties").select("id,name,city").eq("id",propertyId).single(),
    ])
    if(threadError||messageError||propertyError||!thread||!message||!property)return NextResponse.json({error:"No pudimos validar la consulta."},{status:404})
    if(message.sender_kind!=="hotel"||message.sender_user_id!==user.id)return NextResponse.json({error:"Tipo de mensaje inválido."},{status:400})
    const supportEmail=process.env.HOTEL_SUPPORT_EMAIL
    if(!supportEmail||!process.env.RESEND_API_KEY)return NextResponse.json({ok:true,emailConfigured:false})
    // Only recent, authenticated hotel messages may trigger an external notification.
    const age=Date.now()-Date.parse(message.created_at)
    if(!Number.isFinite(age)||age>15*60*1000||age< -60000)return NextResponse.json({ok:true,emailConfigured:true,emailSent:false,reason:"message_expired"})
    const subject="Habitación Llena · Nueva consulta de soporte"
    const text=`Recibiste un mensaje de ${String(property.name||"un alojamiento").replace(/[\r\n]/g," ").slice(0,160)}.\n\nIngresá al panel privado para responder: https://www.habitacionllena.com/pms-admin#soporte\n\nNo se incluye el contenido del mensaje para proteger la información del hotel.`
    const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,"Content-Type":"application/json","Idempotency-Key":"hotel-support/"+message.id},body:JSON.stringify({from:process.env.HOTEL_EMAIL_FROM||"onboarding@resend.dev",to:[supportEmail],subject,text,html:brandedTextEmail("Habitación Llena",text)}),signal:AbortSignal.timeout(10000)})
    const result=await response.json().catch(()=>({}))
    if(!response.ok)return NextResponse.json({ok:true,emailConfigured:true,emailSent:false,error:"El proveedor de correo rechazó el aviso."})
    return NextResponse.json({ok:true,emailConfigured:true,emailSent:true,id:result?.id||null})
  }catch(error){return NextResponse.json({error:"No se pudo notificar a soporte."},{status:500})}
}
