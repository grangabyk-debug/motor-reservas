import { allowedCodes } from "./distribution.mjs"
import { adminSupabase } from "./channelAccess"
export { adminSupabase, requirePropertyRole } from "./channelAccess"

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
