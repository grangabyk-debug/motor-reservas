import { requirePropertyRole, channexRequest, channexMode, channelFailure } from "../../../../../lib/channexServer"
import { allowedCodes, scopedChannels, scopedRules, ruleInput } from "../../../../../lib/distribution.mjs"

const reject = (status) => {
  throw Object.assign(Error(), { status })
}
async function list(path, property) {
  const rows = []
  for (let page = 1; page <= 20; page++) {
    const params = new URLSearchParams({
      "filter[property_id]": property,
      "pagination[limit]": "100",
      "pagination[page]": String(page),
    })
    const { data, meta } = await channexRequest("/api/v1/" + path + "?" + params)
    if (!Array.isArray(data)) reject(502)
    rows.push(...data)
    if (!data.length || rows.length >= Number(meta?.total) || (!meta?.total && data.length < 100)) return rows
  }
  reject(502)
}
export async function POST(request) {
  try {
    const { property_id: pid, action = "list", rule } = await request.json()
    if (!pid || !["list", "create", "update", "delete", "deactivate"].includes(action)) reject(422)
    const { db } = await requirePropertyRole(request, pid)
    const { data: hub, error } = await db
      .from("hotel_channel_hubs")
      .select("id,mode,allowed_channels,external_property_id")
      .eq("property_id", pid)
      .eq("provider", "channex")
      .single()
    const property = hub?.external_property_id
    if (error || !property || hub.mode !== channexMode()) reject(409)
    const [raw, links] = await Promise.all([
      list("channels", property),
      db
        .from("hotel_channel_hub_mappings")
        .select("external_id")
        .eq("property_id", pid)
        .eq("hub_id", hub.id)
        .eq("entity_type", "room_type"),
    ])
    if (links.error) reject(502)
    const channels = scopedChannels(raw, property, allowedCodes(hub.allowed_channels))
    const ids = channels.filter((c) => !c.shared).map((c) => c.id)
    if (action === "deactivate") {
      const own = channels.find(c => c.id===rule?.id && !c.shared && c.active)
      if (!own) reject(403)
      await channexRequest("/api/v1/channels/"+encodeURIComponent(own.id)+"/deactivate",{method:"POST"})
      return Response.json({ok:true})
    }
    const rooms = links.data.map((r) => r.external_id)
    const path = "channel_availability_rules"
    let rules = [],
      rulesUnavailable = false
    if (ids.length) {
      try {
        rules = scopedRules(await list(path, property), property, ids, rooms)
      } catch (e) {
        if (action !== "list") throw e
        rulesUnavailable = true
      }
    }
    if (action === "list")
      return Response.json({ channels, rules, rulesUnavailable }, { headers: { "Cache-Control": "no-store" } })
    if (action !== "create" && !rules.some((r) => r.id === rule?.id)) reject(403)
    const data = ruleInput(rule, property, ids, rooms)
    if (action !== "delete" && !data) reject(422)
    const url = "/api/v1/" + path + (action === "create" ? "" : "/" + encodeURIComponent(rule.id))
    await channexRequest(url, {
      method: { create: "POST", update: "PUT", delete: "DELETE" }[action],
      body: action === "delete" ? undefined : { channel_availability_rule: data },
    })
    return Response.json({ ok: true })
  } catch (error) {
    return channelFailure(error)
  }
}
