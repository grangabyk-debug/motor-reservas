import { fail } from "./channelMapping.mjs"

export function supportsCurrencyTest(env, mode, code, source, target) {
  return env === "preview" && mode === "staging" && code === "BDC" &&
    /^[A-Z]{3}$/.test(target || "") && source !== target
}

// Never publish ARS amounts as prices in another currency. Only closed, unpriced plans for mapping QA.
export async function sandboxPlans({ db, hub, pid, currency, plans, links, request }) {
  if (hub.mode !== "staging" || hub.property_id !== pid || !hub.external_property_id) fail("Entorno de prueba inválido.", 409)
  const property = hub.external_property_id
  const endpoint = "/api/v1/rate_plans"
  const params = new URLSearchParams({ "filter[property_id]": property, "pagination[limit]": "100" })
  const list = await request(endpoint + "?" + params)
  if (!Array.isArray(list.data) || list.meta?.total > list.data.length) fail("No se pudieron verificar todos los planes de prueba.", 409)
  const out = []
  for (const {local, settings} of plans) {
    const room = links.find(x => x.entity_type === "room_type" && x.local_key === local)?.external_id
    if (!room || settings.derived_option) fail("Para esta prueba vinculá las habitaciones sin ajustar precios.")
    const occupancy = settings.occupancy
    const key = [local,"qa",currency,occupancy].join(":")
    const title = [ "QA", currency, occupancy + " pax", room.slice(0,12) ].join(" · ")
    const linked = links.find(x => x.entity_type === "rate_plan" && x.local_key === key)
    const candidates = list.data.filter(x => x.attributes?.title === title &&
      x.relationships?.property?.data?.id === property && x.relationships?.room_type?.data?.id === room)
    if (candidates.length > 1) fail("Hay planes de prueba repetidos. Revisá los planes de la habitación.",409)
    let id = linked?.external_id || candidates[0]?.id
    if (!id) {
      const rate_plan = {
        title, property_id: property, room_type_id: room, currency, sell_mode: "per_room", rate_mode: "manual",
        min_stay_arrival: Array(7).fill(1), min_stay_through: Array(7).fill(1), stop_sell: Array(7).fill(true),
        closed_to_arrival: Array(7).fill(true), closed_to_departure: Array(7).fill(false),
        options: [{ occupancy, is_primary: true, rate: 0 }]
      }
      const created = await request(endpoint, {method:"POST",body:{rate_plan}})
      id = created.data?.id
    }
    if (!id) fail("El proveedor no confirmó el alta del plan en " + currency + ".",502)
    const {data} = await request(endpoint + "/" + encodeURIComponent(id))
    const a = data?.attributes
    if (data?.id !== id || data.relationships?.property?.data?.id !== property ||
        data.relationships?.room_type?.data?.id !== room || a?.currency !== currency || a.title !== title ||
        !Array.isArray(a.stop_sell) || a.stop_sell.length !== 7 || !a.stop_sell.every(x => x === true) ||
        !a.options?.some(o => o.is_primary === true && Number(o.occupancy) === occupancy))
      fail("El proveedor no confirmó la habitación, la moneda, la ocupación o el cierre del plan en " + currency + ".",409)
    if (!linked) {
      const {error} = await db.from("hotel_channel_hub_mappings").insert({
        property_id: pid, hub_id: hub.id, entity_type: "rate_plan", local_key: key, external_id: id,
        metadata: {title, currency, occupancy, sandbox:true, stop_sell:true}
      })
      if (error) fail("No se pudo registrar el vínculo del plan de prueba. Actualizá antes de continuar.",409)
    }
    out.push({rate_plan_id:id, settings})
  }
  return out
}
