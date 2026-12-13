import{NextResponse}from"next/server"
import{createClient}from"@supabase/supabase-js"
import{platformAdminAccess}from"../../../../lib/platformAdminAccess.mjs"
import{EMAIL_CATALOG}from"../../../../lib/transactionalEmail/catalog.mjs"
import{authorizedTestAddress,testConfigured,sendTemplateTest}from"../../../../lib/transactionalEmail/resendTest.mjs"
export const runtime="nodejs",dynamic="force-dynamic"
const json=(body,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})
async function admin(req){
 const authorization=req.headers.get("authorization"),url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
 if(!authorization?.startsWith("Bearer ")||!url||!key)return null
 const client=createClient(url,key,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}})
 if(await platformAdminAccess(client)!=="allowed")return null
 const{data,error}=await client.auth.getUser();return !error&&data?.user?.email_confirmed_at?data.user:null
}
export async function GET(req){try{const user=await admin(req);if(!user)return json({error:"Acceso restringido."},403);return json({configured:testConfigured(process.env),enabled:!!authorizedTestAddress("inbox",user.email,process.env)})}catch{return json({error:"No se pudo verificar la configuración."},503)}}
export async function POST(req){try{
 if(req.headers.get("origin")!==req.nextUrl.origin)return json({error:"Origen no permitido."},403)
 const user=await admin(req);if(!user)return json({error:"Acceso restringido."},403)
 if(!req.headers.get("content-type")?.startsWith("application/json")||Number(req.headers.get("content-length")||0)>2048)return json({error:"Formato inválido."},400)
 const raw=await req.text();if(raw.length>2048)return json({error:"Formato inválido."},400)
 const body=JSON.parse(raw),id=body?.id,scenario=body?.scenario
 if(body?.confirm!==true||!EMAIL_CATALOG.some(x=>x.id===id)||!["inbox","delivered","bounced"].includes(scenario))return json({error:"Confirmá una prueba válida."},400)
 if(!authorizedTestAddress(scenario,user.email,process.env))return json({error:"Prueba todavía no habilitada."},503)
 const result=await sendTemplateTest({id,scenario,adminEmail:user.email,env:process.env})
 return json(result)
 }catch{return json({error:"No se pudo confirmar la aceptación del correo por el proveedor."},502)}}
