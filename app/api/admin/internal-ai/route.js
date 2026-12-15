import {createClient} from "@supabase/supabase-js"
import {validateQuestion,providerRequest,extractAnswer} from "./protocol.mjs"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export const maxDuration=60
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}})
const authOptions={autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}
async function authorized(request){
 const token=request.headers.get("authorization")
 if(!token?.startsWith("Bearer "))return{error:401}
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,publishable=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
 if(!url||!publishable)return{error:503}
 const client=createClient(url,publishable,{global:{headers:{Authorization:token}},auth:authOptions})
 const {data,error}=await client.auth.getUser()
 if(error||!data?.user)return{error:401}
 const team=await client.rpc("hl_is_internal_team")
 if(team.error||team.data!==true)return{error:403}
 return{client,url}
}
function config(){
 const key=process.env.HL_INTERNAL_AI_OPENAI_KEY,model=process.env.HL_INTERNAL_AI_MODEL,serverKey=process.env.SUPABASE_SERVICE_ROLE_KEY
 return process.env.HL_INTERNAL_AI_ENABLED==="true"&&key&&model&&serverKey?{key,model,serverKey}:null
}
const denied=(s)=>json({error:s===403?"No tenés acceso al asistente privado.":s===401?"Sesión inválida.":"Asistente no disponible."},s)
export async function GET(request){
 try{const auth=await authorized(request);if(auth.error)return denied(auth.error);return json({ready:!!config()})}catch{return denied(503)}
}
export async function POST(request){
 let service=null,id=null,claimed=false
 try{
  const auth=await authorized(request);if(auth.error)return denied(auth.error)
  const settings=config();if(!settings)return json({error:"ChatGPT todavía no está configurado."},503)
  if(Number(request.headers.get("content-length")||0)>16000)return json({error:"Consulta demasiado larga."},413)
  const raw=await request.text();if(raw.length>16000)return json({error:"Consulta demasiado larga."},413)
  let input;try{input=validateQuestion(JSON.parse(raw))}catch{}
  if(!input)return json({error:"Escribí una consulta válida de hasta 2000 caracteres."},400)
  id=input.id
  service=createClient(auth.url,settings.serverKey,{auth:authOptions})
  const claim=await auth.client.rpc("hl_admin_ai_claim",{p_id:id,p_question:input.question,p_context_id:input.contextId})
  if(claim.error)return json({error:"No se pudo registrar la consulta."},claim.error.code==="42501"?403:400)
  const state=claim.data?.status
  if(state==="completed")return json({accepted:true,answered:true})
  if(state==="pending")return json({accepted:true,error:"La consulta ya está registrada. Revisá el chat en unos segundos."},409)
  if(state==="failed")return json({accepted:true,error:"La consulta anterior no obtuvo respuesta. Podés escribir una nueva."},409)
  if(state==="daily_limit"||state==="cooldown"||state==="busy")return json({error:state==="daily_limit"?"Se alcanzó el límite diario de consultas.":"Hay una consulta reciente o en curso. Volvé a intentar."},429)
  if(state!=="claimed")return json({error:"No se pudo registrar la consulta."},500)
  claimed=true
  const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+settings.key},body:JSON.stringify(providerRequest(settings.model,input.question,claim.data)),signal:AbortSignal.timeout(35000),cache:"no-store"})
  if(!response.ok)throw Error("provider")
  const answer=extractAnswer(await response.json())
  if(!answer)throw Error("empty answer")
  const finished=await service.rpc("hl_admin_ai_finish",{p_id:id,p_answer:answer})
  if(finished.error||finished.data!==true)throw Error("not persisted")
  return json({accepted:true,answered:true})
 }catch{
  if(claimed&&service&&id){try{await service.rpc("hl_admin_ai_finish",{p_id:id,p_answer:null})}catch{}}
  return json({accepted:claimed,error:claimed?"Tu consulta se guardó, pero ChatGPT no pudo responder. Podés volver a consultarle.":"No se pudo conectar con ChatGPT."},502)
 }
}
