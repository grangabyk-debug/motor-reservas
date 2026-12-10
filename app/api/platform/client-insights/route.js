import {NextResponse} from "next/server"
import {createClient} from "@supabase/supabase-js"
export const runtime="nodejs"
const json=(body,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})
export async function POST(request){
 try{
 const auth=request.headers.get("authorization"),url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
 if(!auth?.startsWith("Bearer "))return json({error:"Sesión requerida."},401)
 if(!url||!key)return json({error:"Servicio no configurado."},503)
 const body=await request.json().catch(()=>null),id=body?.propertyId
 if(typeof id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return json({error:"Hotel inválido."},400)
 const client=createClient(url,key,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}})
 const {data:{user},error}=await client.auth.getUser()
 if(error||!user)return json({error:"Sesión inválida."},401)
 const admin=await client.rpc("hl_is_platform_admin")
 if(admin.error||admin.data!==true)return json({error:"Acceso restringido."},403)
 const health=await client.rpc("hl_platform_client_health",{p_property_id:id})
 if(health.error||!health.data)return json({error:"No se pudo verificar el diagnóstico del hotel."},404)
 const token=process.env.AI_GATEWAY_API_KEY||request.headers.get("x-vercel-oidc-token")||process.env.VERCEL_OIDC_TOKEN
 if(!token)return json({error:"OlivIA no está disponible. Los controles de diagnóstico siguen funcionando."},503)
 const claim=await client.rpc("hl_admin_ai_claim")
 if(claim.error)return json({error:"No se pudo comprobar el límite de IA."},503)
 if(claim.data===-1)return json({error:"Se alcanzó el límite de 20 análisis diarios del administrador."},429)
 // The health RPC contains only aggregate numbers and boolean configuration checks.
 const h=health.data,allowed=["rooms","rooms_incomplete","city_configured","preferences_configured","taxes_confirmed","owners","support_pending","support_urgent","ideas_pending","cash_open_hours","tasks_open","tasks_overdue"]
 const facts=Object.fromEntries(allowed.map(k=>[k,typeof h[k]==="boolean"||typeof h[k]==="number"?h[k]:null]))
 const result=await fetch("https://ai-gateway.vercel.sh/v1/chat/completions",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({model:"openai/gpt-4.1-mini",messages:[{role:"system",content:"Sos OlivIA Gestión, asistente de seguimiento hotelero de solo lectura. Con los indicadores agregados suministrados, sugerí hasta tres prioridades concretas para el equipo de soporte. Español argentino profesional, máximo 180 palabras. Diferenciá hechos de sugerencias. No inventes datos, fallas, causas, ingresos ni resultados; no diagnostiques errores técnicos sin evidencia. Un valor nulo de caja significa que no hay turno abierto. La confirmación fiscal es un control parcial, no una validación legal. No indiques cambiar datos sin aprobación humana. Si no hay alertas, explicá qué controles se consultaron y sugerí seguimiento razonable."},{role:"user",content:JSON.stringify(facts)}],max_tokens:400,temperature:.2}),signal:AbortSignal.timeout(22000)})
 if(!result.ok)return json({error:"El proveedor de IA no respondió correctamente. Consultá el diagnóstico disponible."},503)
 const payload=await result.json(),answer=payload.choices?.[0]?.message?.content
 if(typeof answer!=="string"||!answer.trim())return json({error:"No se recibió un análisis válido."},503)
 return json({answer:answer.trim().slice(0,3000),generatedAt:new Date().toISOString(),remaining:claim.data})
 }catch{return json({error:"No se pudo completar el análisis. El diagnóstico de reglas sigue disponible."},503)}
}
