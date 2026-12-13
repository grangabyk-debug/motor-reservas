import{createClient}from"@supabase/supabase-js"
import{platformAdminAccess}from"../../../../lib/platformAdminAccess.mjs"
import{guestQuota}from"../../../../lib/transactionalEmail/guestQuota.mjs"
export const runtime="nodejs",dynamic="force-dynamic"
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}})
export async function GET(req){
 try{
 const authorization=req.headers.get("authorization"),url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY
 if(!authorization?.startsWith("Bearer "))return json({error:"Acceso restringido."},403)
 if(!url||!key||!secret)return json({error:"Servicio no configurado."},503)
 const opts={auth:{persistSession:false,autoRefreshToken:false}},client=createClient(url,key,{...opts,global:{headers:{Authorization:authorization}}})
 if(await platformAdminAccess(client)!=="allowed")return json({error:"Acceso restringido."},403)
 const admin=createClient(url,secret,opts),page=Number(new URL(req.url).searchParams.get("page")||0),size=20
 if(!Number.isSafeInteger(page)||page<0||page>10000)return json({error:"Página inválida."},400)
 const {data,error,count}=await admin.from("properties").select("id,name",{count:"exact"}).order("name").order("id").range(page*size,(page+1)*size-1)
 if(error)throw error
 const rows=await Promise.all((data||[]).map(async p=>{try{return {id:p.id,name:p.name,usage:await guestQuota(admin,p.id)}}catch{return{id:p.id,name:p.name,usage:null}}}))
 return json({rows,total:count??0,page,size})
 }catch{return json({error:"No pudimos consultar el consumo."},503)}
}
