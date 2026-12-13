import{createClient}from"@supabase/supabase-js"
import{guestQuota}from"../../../../lib/transactionalEmail/guestQuota.mjs"
import{validPropertyId}from"../../../../lib/transactionalEmail/hotelIdentity.mjs"
export async function GET(req){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}})
 try{
 const auth=req.headers.get("authorization"),propertyId=new URL(req.url).searchParams.get("property"),url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY
 if(!auth?.startsWith("Bearer "))return reply({error:"Sesión inválida."},401)
 if(!validPropertyId(propertyId))return reply({error:"Propiedad inválida."},400)
 if(!url||!key||!secret)return reply({error:"Servicio no configurado."},503)
 const opts={auth:{persistSession:false,autoRefreshToken:false}},client=createClient(url,key,{...opts,global:{headers:{Authorization:auth}}})
 const {data:{user},error}=await client.auth.getUser();if(error||!user)return reply({error:"Sesión inválida."},401)
 const [p,m]=await Promise.all([client.from("properties").select("owner_id").eq("id",propertyId).maybeSingle(),client.from("property_members").select("role").eq("property_id",propertyId).eq("user_id",user.id).maybeSingle()])
 if(p.error||!p.data||!(p.data.owner_id===user.id||(!m.error&&m.data?.role)))return reply({error:"Sin acceso."},403)
 return reply(await guestQuota(createClient(url,secret,opts),propertyId))
 }catch{return reply({error:"No pudimos consultar el consumo."},503)}
}
