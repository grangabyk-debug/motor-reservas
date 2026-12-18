import { allowedCodes } from "./distribution.mjs"
import { resolveCommercial } from "../app/pms-next/core/releaseProfile.mjs"
import { createClient } from "@supabase/supabase-js"

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()

export const CHANNEX_CHANNELS = allowedCodes(null)

export function channexBaseUrl() {
  const explicit = String(process.env.CHANNEX_BASE_URL || "").trim().replace(/\/$/, "")
  if (explicit) return explicit
  return String(process.env.CHANNEX_ENV || "staging").toLowerCase() === "production"
    ? "https://app.channex.io"
    : "https://staging.channex.io"
}

export function channexMode() {
  return channexBaseUrl().includes("staging.channex.io") ? "staging" : "live"
}

export function adminSupabase(key = SUPABASE_SECRET_KEY) {
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    throw new Error("Faltan las variables de Supabase del servidor.")
  }
  return createClient(SUPABASE_URL, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function requirePropertyRole(request, propertyId, roles = ["owner", "manager"]) {
  const authorization = request.headers.get("authorization") || ""
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : ""
  if (!accessToken) {
    const error = new Error("Sesión no autorizada.")
    error.status = 401
    throw error
  }

  const viewer=createClient(SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{
    global:{headers:{Authorization:authorization}},auth:{autoRefreshToken:false,persistSession:false}
  })
  const db = adminSupabase()
  const { data: { user }, error: userError } = await viewer.auth.getUser(accessToken)
  if (userError || !user) {
    const error = new Error("Sesión inválida.")
    error.status = 401
    throw error
  }

  const result=await viewer.rpc("hl_property_subscription_snapshot",{p_property_id:propertyId})
  const access=resolveCommercial(result.data)
  if(result.error||!access?.modules?.core_pms||!access?.modules?.channel_manager)throw Object.assign(Error("Sin acceso a distribución."),{status:403})
  const { data: property, error: propertyError } = await viewer
    .from("properties")
    .select("id,owner_id,name,city")
    .eq("id", propertyId)
    .maybeSingle()
  if (propertyError) throw propertyError
  if (!property) {
    const error = new Error("Propiedad inexistente.")
    error.status = 404
    throw error
  }

  let role = property.owner_id === user.id ? "owner" : null
  if (!role) {
    const { data: member, error: memberError } = await viewer
      .from("property_members")
      .select("role")
      .eq("property_id", propertyId)
      .eq("user_id", user.id)
      .maybeSingle()
    if (memberError) throw memberError
    role = member?.role || null
  }

  if (!role || (roles.length && !roles.includes(role))) {
    const error = new Error("No tenés permisos para administrar el Channel Hub de esta propiedad.")
    error.status = 403
    throw error
  }

  return { db, viewer, user, role, property }
}

export async function channexRequest(path, options = {}) {
  if(process.env.VERCEL_ENV==="preview"&&channexMode()!=="staging")throw Object.assign(Error("Entorno incompatible."),{status:409})
  const apiKey = String(process.env.CHANNEX_API_KEY || "").trim()
  if (!apiKey) {
    const error = new Error("Falta configurar CHANNEX_API_KEY en Vercel para activar el Channel Hub.")
    error.status = 503
    error.code = "channex_not_configured"
    throw error
  }

  const response = await fetch(`${channexBaseUrl()}${path}`, {
    method: options.method || "GET",
    headers: {
      "Content-Type": "application/json",
      "user-api-key": apiKey,
      ...(options.headers || {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  })

  const payload = await response.json().catch(() => ({}))
  if (!response.ok || payload?.errors) {
    const title = payload?.errors?.title || payload?.errors?.code || `Channex respondió ${response.status}`
    const details = payload?.errors?.details
    const detailText = details ? ` · ${typeof details === "string" ? details : JSON.stringify(details)}` : ""
    const error = new Error(`${title}${detailText}`)
    Object.defineProperty(error, "providerErrors", { value: payload?.errors })
    error.status = response.ok ? 502 : response.status || 502
    throw error
  }
  return payload
}


export function channelFailure(error) {
  const status=[401,403,404,409,422,503].includes(error?.status)?error.status:502
  const messages={401:"Sesión vencida. Volvé a ingresar.",403:"No tenés permiso para administrar canales.",404:"No se encontró la conexión.",409:"Revisá la preparación y el entorno del alojamiento.",422:"Revisá los datos de la conexión o regla.",503:"La conectividad todavía no está configurada en este entorno."}
  return Response.json({error:messages[status]||"No se pudo confirmar la operación. Actualizá el estado antes de reintentar."},{status})
}

export async function verifiedStorage(db,pid) {
  const probe=client=>client.from("hotel_channel_hubs").select("id").eq("property_id",pid).maybeSingle()
  const result=await probe(db)
  if(!result.error)return db
  const fallback=process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if(result.status===401 && fallback && fallback!==SUPABASE_SECRET_KEY){
    const other=adminSupabase(fallback)
    if(!(await probe(other)).error)return other
  }
  return null
}
