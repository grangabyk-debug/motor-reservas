import{createClient}from"@supabase/supabase-js"
import{makeReplyProof,isAuthorizedMailbox}from"../../../../lib/transactionalEmail/hotelIdentityServer.mjs"
import{validPropertyId,cleanEmail}from"../../../../lib/transactionalEmail/hotelIdentity.mjs"
export async function POST(request){
 const fail=(error,status)=>Response.json({error},{status,headers:{"Cache-Control":"no-store"}})
 try{
 const auth=request.headers.get("authorization"),url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY
 if(!auth?.startsWith("Bearer "))return fail("Sesión inválida.",401)
 if(!url||!key||!secret)return fail("Servicio no configurado.",503)
 const client=createClient(url,key,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}})
 const {data:{user},error}=await client.auth.getUser();if(error||!user)return fail("Sesión inválida.",401)
 const body=await request.json(),propertyId=body?.property_id
 if(!validPropertyId(propertyId))return fail("Propiedad inválida.",400)
 if(!await isAuthorizedMailbox(client,propertyId,user))return fail("Se requiere una cuenta de gestión con correo confirmado.",403)
 return Response.json({reply_to:cleanEmail(user.email),proof:makeReplyProof(secret,propertyId,user)},{headers:{"Cache-Control":"no-store"}})
 }catch{return fail("No pudimos confirmar el correo.",400)}
}
