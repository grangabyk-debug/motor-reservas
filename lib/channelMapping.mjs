import { adapters } from "./distribution.mjs"

export function fail(message, status = 422) {
  throw Object.assign(new Error(message), { publicMessage: message, status })
}
export function credentials({ code, hotel, user, password }) {
  if (!["BDC", "AGO", "EXP", "DDC"].includes(code) || typeof hotel !== "string" || !/^\d{1,20}$/.test(hotel))
    fail("Revisá el ID numérico del alojamiento.")
  const settings = { hotel_id: hotel }
  if (code === "DDC") {
    if (![user, password].every((x) => typeof x === "string" && x.trim() && x.length <= 256))
      fail("Ingresá el usuario y la contraseña del canal.")
    Object.assign(settings, { partner_account: "channex", user, password })
  }
  return { channel: adapters[code], settings }
}
const validId = (x) => (typeof x === "string" ? !!x.trim() && x.length <= 100 : Number.isSafeInteger(x))
export function normalize(data, currency) {
  if (!Array.isArray(data?.rooms) || !["OBP", "Standard"].includes(data.pricing_type))
    fail("El canal no devolvió un inventario compatible. Revisá la configuración en la extranet.")
  const rooms = data.rooms
    .filter((r) => validId(r.id) && Array.isArray(r.rates))
    .map((r) => ({
      id: r.id,
      title: String(r.title || r.id),
      rates: r.rates
        .filter((p) => validId(p.id) && !p.readonly)
        .map((p) => {
          const occ = data.pricing_type === "Standard" ? [Number(p.max_persons)] : (p.occupancies || []).map(Number)
          return { id: p.id, title: String(p.title || p.id), occupancies: occ.filter((n) => Number.isInteger(n) && n > 0) }
        })
        .filter((p) => p.occupancies.length),
    }))
    .filter((r) => r.rates.length)
  if (!rooms.length) fail("El canal no ofrece planes editables. Verificá las categorías, las tarifas y la autorización.")
  return { rooms, pricing: data.pricing_type, currency }
}
export async function inspect(input, request) {
  const body = credentials(input)
  const call = async (path) => (await request("/api/v1/channels/" + path, { method: "POST", body })).data
  if ((await call("test_connection"))?.success !== true)
    fail("El canal rechazó la conexión. Revisá el ID y la autorización del proveedor en la extranet.")
  const [mapping, details] = await Promise.all([call("mapping_details"), input.code === "DDC" ? null : call("connection_details")])
  const currency = details?.attributes?.currency || details?.currency || null
  if (input.code !== "DDC" && !/^[A-Z]{3}$/.test(currency || ""))
    fail("El canal no confirmó la moneda. Volvé a consultar antes de guardar.")
  return normalize(mapping, currency)
}
const operations = { "+%": "increase_by_percent", "-%": "decrease_by_percent", "+": "increase_by_amount", "-": "decrease_by_amount" }
export function buildPlans(input, inventory, local) {
  if (
    !Array.isArray(input.rows) ||
    !input.rows.length ||
    input.rows.length > local.length ||
    input.pricing !== inventory.pricing ||
    !/^[A-Z]{3}$/.test(input.currency || "") ||
    (inventory.currency && inventory.currency !== input.currency)
  )
    fail("Revisá el mapeo y la moneda del canal.")
  const seen = new Set(),
    linked = new Set()
  return input.rows.map((row) => {
    const type = local.find((r) => r.id === row?.id)
    const room = inventory.rooms.find((r) => String(r.id) === row?.room)
    const plan = room?.rates.find((p) => String(p.id) === row.plan)
    if (
      !type ||
      !plan ||
      !plan.occupancies.includes(row.occupancy) ||
      row.occupancy > type.capacity ||
      seen.has(type.id) ||
      linked.has(room.id)
    )
      fail("Revisá las categorías, los planes y la ocupación. El inventario pudo haber cambiado.")
    seen.add(type.id)
    linked.add(room.id)
    const { unit, amount } = row.adjust || {}
    if (
      !Object.hasOwn(operations, unit) ||
      typeof amount !== "string" ||
      !/^\d{1,10}(\.\d{1,2})?$/.test(amount) ||
      (unit === "-%" && +amount >= 100) ||
      (unit === "-" && +amount > 0 && !(type.base_price > +amount))
    )
      fail("Revisá el ajuste de tarifa. Usá hasta dos decimales y dejá un importe positivo.")
    const settings = {
      room_type_code: room.id,
      rate_plan_code: plan.id,
      occupancy: row.occupancy,
      pricing_type: inventory.pricing,
      primary_occ: true,
    }
    if (input.code === "BDC") settings.readonly = false
    if (+amount) settings.derived_option = { rate: [[operations[unit], amount]] }
    return { local: type.id, settings }
  })
}
export function attachPlans(plans, links) {
  return plans.map(({ local, settings }) => {
    const rate_plan_id = links.find((x) => x.entity_type === "rate_plan" && x.local_key === local)?.external_id
    if (!rate_plan_id || !links.some((x) => x.entity_type === "room_type" && x.local_key === local && x.external_id))
      fail("Falta preparar una categoría o una tarifa del alojamiento.", 409)
    return { rate_plan_id, settings }
  })
}

// Preview only. Suggest a full, unambiguous capacity match for review. Never persist from navigation.
export function suggestMapping(eligible,inventory){
 const used=new Set()
 const proposals={}
 for(const item of eligible){
   const occupancy=Number(item.adults||item.capacity)
   if(!Number.isInteger(occupancy)||occupancy<1)return null
   const candidates=inventory.rooms.filter(room=>room.rates.some(rate=>Math.max(...rate.occupancies)===occupancy))
   if(candidates.length!==1||used.has(candidates[0].id))return null
   const match=candidates[0]
   const rates=match.rates.filter(rate=>Math.max(...rate.occupancies)===occupancy)
   const plan=rates.find(rate=>/^(standard|base|bar)( rate)?$/i.test(rate.title))||rates[0]
   used.add(match.id)
   proposals[item.id]={room:String(match.id),plan:String(plan.id),occupancy,adjust:{unit:"+%",amount:"0"}}
 }
 return eligible.length?proposals:null
}

// Never expose upstream response text or credentials to the client.
const mappingFields = ["room_type_code", "rate_plan_code", "occupancy", "primary_occ", "pricing_type",
  "rate_plan_id", "rate_plans", "readonly", "group_id", "title", "hotel_id", "properties", "currency", "settings", "channel",
  "property_id", "hotel_code", "unique_id", "channel_id", "connection_id", "channel_code", "property_code", "base"]
const conflict = /\b(already (?:exists|in use|taken|been taken|connected|used|linked)|has been taken|is in use|duplicate)\b/i

export function mappingError(error) {
  const fields = new Set()
  let channelConflict = false, currency = false, duplicate = false, missing = false
  function check(value, path = []) {
    if (Array.isArray(value)) return value.forEach(item => check(item, path))
    if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) check(child, [...path, ...key.toLowerCase().split(/\W+/)])
      return
    }
    if (typeof value !== "string") return
    const msg = value.toLowerCase()
    const keys = [...path, ...msg.split(/\W+/)].filter(k => mappingFields.includes(k))
    for (const key of keys) fields.add(key)
    if (/\b(does not exist|not found|doesn't exist)\b/.test(msg)) {
      missing = true
      return
    }
    if (keys.includes("currency") || /\b(currency|exchange rate)\b/.test(msg)) currency = true
    const direct = /\b(?:channel|connection|hotel id|hotel_id) (?:with (?:the |this |same |these |provided )*(?:settings|credentials|hotel id|hotel_id|code) )?(?:is )?already (?:exists?|in use|connected|taken)\b/.test(msg) ||
      /^(channel_already_exists|channel_exists|hotel_id_taken)$/.test(msg)
    if (direct || conflict.test(msg)) {
      duplicate = true
      const field = keys.at(-1)
      if (direct || ["hotel_id","hotel_code","property_code"].includes(field) ||
          (field === "channel" && path.at(-1) === "channel" && !path.includes("rate_plans"))) channelConflict = true
    }
  }
  const errors = error?.providerErrors
  if (!errors) check(error?.message)
  else for (const entry of Array.isArray(errors) ? errors : [errors]) {
    // JSON:API title describes the error. Only details.title refers to the channel title.
    if (typeof entry === "string") check(entry)
    else {
      check(entry?.details)
      check(entry?.detail)
      check(entry?.title)
      check(entry?.code)
    }
  }
  const status = Number.isInteger(error?.status) ? error.status : 502
  const prefix = "El proveedor rechazó el guardado (" + status + "). "
  if (channelConflict) return prefix + "El proveedor informa que ya existe una conexión para el canal o el ID. Revisá Mis canales."
  const hint = [...fields].filter(k => k !== "base").join(", ")
  if (currency && !missing && !duplicate) return prefix + "Verificá la moneda de los planes y la de la extranet."
  const reason = missing ? "Falta una referencia." : duplicate ? (hint ? "Hay un valor duplicado." : "Se informó un duplicado sin identificar el campo.") : ""
  return prefix + [reason, hint ? "Revisá estos campos: " + hint + "." : "Revisá Mis canales antes de reintentar."].filter(Boolean).join(" ")
}

// A failed POST may still have reached the provider. Never retry the write automatically.
export function matchesSavedMapping(data, hotel, currency, plans) {
  const a = data?.attributes
  if (a?.is_active !== false || String(a.settings?.hotel_id) !== hotel || a.currency !== currency ||
      !Array.isArray(a.rate_plans) || !plans.length || a.rate_plans.length !== plans.length) return false
  return plans.every(p => a.rate_plans.some(x =>
    x.rate_plan_id === p.rate_plan_id &&
    String(x.settings?.room_type_code) === String(p.settings.room_type_code) &&
    String(x.settings?.rate_plan_code) === String(p.settings.rate_plan_code) &&
    Number(x.settings?.occupancy) === p.settings.occupancy &&
    JSON.stringify(x.settings?.derived_option?.rate || []) === JSON.stringify(p.settings.derived_option?.rate || [])
  ))
}

// Explicitly requested sandbox review, with the occupancy of every selected rate shown before saving.
export function suggestLimitedMapping(eligible, inventory) {
  const rows = {}
  const available = new Set(inventory.rooms)
  for (const r of [...eligible].sort((a,b) => b.adults-a.adults)) {
    const choices = [...available].flatMap(room => room.rates.map(plan => ({
      room, plan, occupancy: Math.max(...plan.occupancies.filter(n => n<=r.adults)),
    }))).filter(x=>x.occupancy>0)
    choices.sort((a,b)=>b.occupancy-a.occupancy || Math.max(...b.plan.occupancies)-Math.max(...a.plan.occupancies))
    if(!choices.length)return null
    const {room,plan,occupancy}=choices[0]
    rows[r.id]={room:String(room.id),plan:String(plan.id),occupancy,adjust:{unit:"+%",amount:"0"}}
    available.delete(room)
  }
  return eligible.length?rows:null
}
