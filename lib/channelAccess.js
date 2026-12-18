import { resolveCommercial } from "../app/pms-next/core/releaseProfile.mjs"
import { createClient } from "@supabase/supabase-js"

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()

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
