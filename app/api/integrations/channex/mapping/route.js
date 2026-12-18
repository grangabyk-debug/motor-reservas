import { sandboxPlans, supportsCurrencyTest } from "../../../../../lib/channelSandbox.mjs"
import { createHash } from "node:crypto"
import { verifiedStorage, channelFailure, channexRequest, channexMode, requirePropertyRole } from "../../../../../lib/channexServer"
import { ensureHub, provisionInventoryModel } from "../../../../../lib/channelProvision"
import { allowedCodes, scopedChannels, usesHotelIdWizard } from "../../../../../lib/distribution.mjs"
import { matchesSavedMapping, mappingError, attachPlans, buildPlans, credentials, fail, inspect } from "../../../../../lib/channelMapping.mjs"

const reply = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } })
async function read(query) {
  const { error, data } = await query
  if (error) fail("No se pudo consultar la configuración del hotel.", 502)
  return data
}
const channels = "/api/v1/channels"
async function listChannels(hub, input) {
  const params = new URLSearchParams({ "filter[property_id]": hub.external_property_id, "pagination[limit]": "100" })
  const result = await channexRequest(channels + "?" + params)
  if (!Array.isArray(result.data) || result.meta?.total > result.data.length) fail("Actualizá la lista de canales antes de seguir.", 409)
  return scopedChannels(result.data, hub.external_property_id, [input.code])
}
async function existing(hub, input) {
  if (!hub?.external_property_id) return null
  const list = await listChannels(hub, input)
  if (!input.id && !list.length) return null
  const match = list.find((x) => x.id === input.id)
  if (!match || match.shared || match.active || match.mapped !== 0)
    fail("Ya existe una conexión o cambió su estado. Revisá Mis canales.", 409)
  const { data } = await channexRequest(channels + "/" + encodeURIComponent(match.id))
  const own = scopedChannels([data], hub.external_property_id, [input.code])[0]
  if (!own || own.id !== match.id || own.shared || own.active || own.mapped !== 0 || !data.attributes.settings?.hotel_id)
    fail("La conexión ya no está disponible para completar el mapeo.", 409)
  return { id: own.id, hotel: String(data.attributes.settings.hotel_id) }
}
export async function POST(request) {
  let stage = "access", verified = ""
  try {
    const input = await request.json()
    const { property_id: pid, action, code } = input
    if (!pid || !["inspect", "save"].includes(action)) fail("Solicitud incompleta.")
    const { db:admin, viewer, user, property } = await requirePropertyRole(request, pid)
    let hub = await read(viewer.from("hotel_channel_hubs").select("*").eq("property_id", pid).eq("provider", "channex").maybeSingle())
    if (!allowedCodes(hub?.allowed_channels).includes(code) || !usesHotelIdWizard(code)) fail("El canal requiere una autorización diferente.", 403)
    if (hub?.external_property_id && hub.mode !== channexMode()) fail("Revisá el entorno de distribución.", 409)
    stage = "probe"
    const prior = await existing(hub, input)
    if (prior) input.hotel = prior.hotel
    const db=await verifiedStorage(admin,pid)
    let inventory
    try {
      inventory=await inspect(input,channexRequest)
    } catch (e) {
      if(![401,403].includes(e.status))throw e
      let reason="La cuenta del proveedor no autorizó la consulta de mapeo."
      try {
        await channexRequest("/api/v1/properties?pagination[limit]=1")
      } catch (probe) {
        reason=probe.status===401?"El proveedor rechazó la clave de conexión del servidor (401).":
          probe.status===403?"El proveedor denegó el acceso a propiedades (403).":"No se pudo comprobar el acceso del servidor al proveedor."
      }
      fail(reason+(db?"":" Tampoco se pudo validar el acceso del servidor a la base del hotel."),502)
    }
    const canTest = supportsCurrencyTest(process.env.VERCEL_ENV, channexMode(), code, input.baseCurrency, inventory.currency)
    if (action === "inspect") return reply({ ...inventory, canTest, hotel: input.hotel, storageReady: !!db })
    if(!db)fail("No se pudo validar el acceso del servidor a la base del hotel.",502)
    stage = "prepare"
    const [types, units, settingsRow] = await Promise.all([
      read(
        viewer
          .from("hotel_room_types")
          .select("id,adults,capacity,base_price")
          .eq("property_id", pid)
          .eq("active", true)
          .eq("online_bookable", true),
      ),
      read(viewer.from("habitaciones").select("room_type_id").eq("property_id", pid).eq("activa", true).eq("online_bookable", true)),
      read(viewer.from("property_settings").select("settings").eq("property_id", pid).maybeSingle()),
    ])
    const settings = settingsRow?.settings || {}
    if ((settings.pricing?.rate_currency || "ARS") !== input.baseCurrency) fail("La moneda del hotel cambió. Actualizá los datos.", 409)
    const local = types
      .filter((t) => units.some((u) => u.room_type_id === t.id))
      .map((t) => ({ ...t, capacity: Number(t.adults || t.capacity || 1) }))
    const plans = buildPlans(input, inventory, local)
    if (input.testCurrency && (!canTest || input.testCurrency !== inventory.currency || plans.some(p => p.settings.derived_option)))
      fail("La prueba requiere staging, la moneda del canal y ajustes en cero.",409)
    hub = await ensureHub(db, user, property, settings)
    if (!allowedCodes(hub.allowed_channels).includes(code)) fail("Canal restringido.", 403)
    await provisionInventoryModel(db, viewer, pid, hub, settings)
    const links = await read(
      db.from("hotel_channel_hub_mappings").select("entity_type,local_key,external_id").eq("property_id", pid).eq("hub_id", hub.id),
    )
    let rate_plans = attachPlans(plans, links)
    if (input.testCurrency) {
      stage = "currency"
      rate_plans = await sandboxPlans({db, hub, pid, currency:inventory.currency, plans, links, request:channexRequest})
      verified = rate_plans.length + " planes verificados en " + inventory.currency + " con ventas cerradas. "
      stage = "prepare"
    }
    const external = hub.external_property_id
    const groups = (await channexRequest("/api/v1/properties/" + encodeURIComponent(external))).data?.relationships?.groups?.data || []
    const group_id = groups.find((g) => g.id === hub.external_group_id)?.id || (groups.length === 1 && groups[0].id)
    if (!group_id) fail("No se pudo identificar el grupo del alojamiento.", 409)
    await existing(hub, input)
    stage = "save"
    const suffix = createHash("sha256").update(JSON.stringify([external, code, input.hotel])).digest("hex").slice(0, 12)
    const channel = prior
      ? { rate_plans }
      : { ...credentials(input), properties: [external], group_id, title: [credentials(input).channel, property.name].join(" · ").slice(0,85) + " · " + suffix, ...(inventory.currency?{}:{currency: input.currency}), rate_plans }
    const path = prior ? channels + "/" + encodeURIComponent(prior.id) : channels
    let id, failure
    try {
      const saved = await channexRequest(path, { method: prior ? "PUT" : "POST", body: { channel } })
      id = saved.data?.id
    } catch (e) {
      failure = e
    }
    stage = "verify"
    if (!id) {
      // Read back only the current property's one unshared connection, including after a timeout.
      const own = (await listChannels(hub, input)).filter(c => !c.shared && !c.active && (!prior || c.id === prior.id))
      if (own.length !== 1) {
        if (failure) return reply({ error: verified + mappingError(failure) }, 502)
        fail("No se confirmó el guardado. Revisá Mis canales antes de reintentar.", 502)
      }
      id = own[0].id
    }
    if (prior && prior.id !== id) fail("La conexión cambió. Revisá Mis canales.", 409)
    const { data } = await channexRequest(channels + "/" + encodeURIComponent(id))
    const confirmed = scopedChannels([data], external, [code])[0]
    if (!confirmed || confirmed.id !== id || confirmed.shared || !matchesSavedMapping(data, input.hotel, input.currency, rate_plans)) {
      if (failure) return reply({ error: verified + mappingError(failure) }, 502)
      fail("Revisá Mis canales. El canal no confirmó todos los vínculos, la inactividad o la moneda.", 409)
    }
    return reply({ saved: true, mapped: confirmed.mapped, active: false })
  } catch (e) {
    if (e.publicMessage) return reply({ error: e.publicMessage }, e.status)
    if (stage === "currency") return reply({error:"Preparación de planes de prueba. " + mappingError(e)},502)
    if (stage === "access" || e.status === 503) return channelFailure(e)
    if(e.status===401||e.status===403)return reply({error:"El proveedor rechazó el acceso del servidor. Verificá la configuración de conectividad."},502)
    return reply(
      {
        error:
          stage === "probe"
            ? "No se pudo consultar el canal. Verificá el ID y la autorización en la extranet."
            : stage === "prepare"
              ? "No se pudieron preparar las categorías o tarifas. Revisá la configuración del alojamiento."
              : "El canal no confirmó el guardado. Revisá Mis canales antes de reintentar.",
      },
      502,
    )
  }
}
