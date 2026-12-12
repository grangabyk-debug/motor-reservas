import{createHash}from"node:crypto"
import{createClient}from"@supabase/supabase-js"
export const dynamic="force-dynamic"
const headers={"Cache-Control":"no-store"}
export async function GET(request,{params}){
 try{
  const {slug}=await params,qs=new URL(request.url).searchParams,month=qs.get("month")||"",guests=Number(qs.get("guests")||2),nights=Number(qs.get("nights")||1)
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!Number.isInteger(guests)||guests<1||guests>20||!Number.isInteger(nights)||nights<1||nights>30)return Response.json({error:"Consulta de calendario inválida."},{status:400,headers})
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if(!url||!key)throw Error("Configuración faltante")
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
  const ip=(request.headers.get("x-forwarded-for")||request.headers.get("x-real-ip")||"unknown").split(",")[0].trim(),session=createHash("sha256").update(ip+"|"+(request.headers.get("user-agent")||"")).digest("hex").slice(0,48)
  const limit=await client.rpc("hl_public_booking_rate_limit",{p_slug:slug,p_client_key:"calendar:"+session,p_limit:30,p_window_minutes:10})
  if(limit.error)throw limit.error
  if(limit.data!==true)return Response.json({error:"Demasiadas consultas de calendario."},{status:429,headers:{...headers,"Retry-After":"120"}})
  const {data,error}=await client.rpc("hl_public_booking_calendar",{p_slug:slug,p_month:month+"-01",p_guests:guests,p_nights:nights})
  if(error)throw error
  return Response.json(data,{headers})
 }catch(error){console.error("booking rate calendar",error);return Response.json({error:"No pudimos consultar el calendario."},{status:400,headers})}
}
