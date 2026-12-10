import {NextResponse} from "next/server"
import {createClient} from "@supabase/supabase-js"
export const dynamic="force-dynamic"
const json=(body,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})
export async function GET(request){
 try{
 const auth=request.headers.get("authorization"),url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
 if(!auth?.startsWith("Bearer "))return json({error:"Sesión requerida."},401)
 if(!url||!key)return json({error:"Conexión no configurada."},503)
 const client=createClient(url,key,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}})
 const {data:{user},error}=await client.auth.getUser()
 if(error||!user)return json({error:"Sesión inválida."},401)
 const admin=await client.rpc("hl_is_platform_admin")
 if(admin.error||admin.data!==true)return json({error:"Acceso restringido."},403)
 return json({checkedAt:new Date().toISOString(),database:"verified",environment:process.env.VERCEL_ENV||null,branch:process.env.VERCEL_GIT_COMMIT_REF||null,commit:process.env.VERCEL_GIT_COMMIT_SHA||null,version:process.env.npm_package_version||"1.0.0"})
 }catch{return json({error:"No se pudo verificar la instancia actual."},503)}
}
