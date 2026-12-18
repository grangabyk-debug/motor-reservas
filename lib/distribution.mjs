export const catalog = [
  [
    "BDC",
    "Booking.com",
    "B.",
    "#003580",
    "Global",
    "En la extranet, solicitá la conexión con el proveedor de conectividad y verificá el ID del alojamiento.",
  ],
  [
    "ABB",
    "Airbnb",
    "A",
    "#da3553",
    "Global",
    "Autorizá la cuenta que administra los anuncios y vinculá cada anuncio con su categoría.",
  ],
  [
    "EXP",
    "Expedia",
    "E",
    "#202d62",
    "Global",
    "Revisá el identificador del establecimiento y los planes tarifarios en Partner Central.",
  ],
  [
    "DDC",
    "Despegar",
    "D",
    "#6435bd",
    "Latinoamérica",
    "Confirmá el código del hotel y la moneda con tu ejecutivo de cuenta.",
  ],
  [
    "AGO",
    "Agoda",
    "Ag",
    "#4161bc",
    "Global",
    "Verificá el ID del hotel y la configuración del proveedor de conectividad en YCS.",
  ],
].map(([code, name, mark, color, region, guide]) => ({ code, name, mark, color, region, guide }))
export function allowedCodes(list) {
  return catalog.map((x) => x.code).filter((code) => list == null || (Array.isArray(list) && list.includes(code)))
}
export const adapters = { BDC: "BookingCom", EXP: "Expedia", DDC: "Despegar", AGO: "Agoda", ABB: "Airbnb" }
export function scopedChannels(rows, property, codes) {
  return rows.flatMap(({ id, attributes: a }) => {
    const code = codes.find(key => key === a?.channel || adapters[key] === a?.channel || (key === "ABB" && a?.channel === "AirBNB"))
    if (!id || !code || !Array.isArray(a.properties) || !a.properties.includes(property))
      return []
    return [
      {
        id,
        code,
        title: a.properties.length === 1 ? a.title : "",
        shared: a.properties.length !== 1,
        active: a.is_active === true,
        currency: a.currency || "",
        mapped: Array.isArray(a.rate_plans) && a.properties.length === 1 ? a.rate_plans.length : null,
      },
    ]
  })
}
export const days = ["mo", "tu", "we", "th", "fr", "sa", "su"]
export const types = {
  close_out: "Cierre de ventas",
  max_availability: "Cupo máximo",
  availability_offset: "Reservar para venta directa",
}
export function scopedRules(rows, property, channels, rooms) {
  return rows.flatMap(({ id, attributes: a, relationships }) => {
    if (!id || relationships?.property?.data?.id !== property || !Object.hasOwn(types, a?.type)) return []
    const { title, type, value, start_date, end_date, days, affected_channels, affected_room_types } = a
    if (!subset(affected_channels, channels) || !subset(affected_room_types, rooms)) return []
    return [{ id, title, type, value, start_date, end_date, days, affected_channels, affected_room_types }]
  })
}
const subset = (values, allowed) =>
  Array.isArray(values) && values.length > 0 && values.every((v) => allowed.includes(v))
function dateValid(day) {
  return (
    typeof day === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0, 10) === day
  )
}
export function ruleInput(input, property, channels, rooms) {
  const { type, title, start_date, end_date, affected_channels, affected_room_types, value } = input || {}
  if (
    !Object.hasOwn(types, type) ||
    typeof title !== "string" ||
    !title.trim() ||
    title.length > 100 ||
    !dateValid(start_date) ||
    !dateValid(end_date) ||
    end_date < start_date ||
    !subset(affected_channels, channels) ||
    !subset(affected_room_types, rooms) ||
    !subset(input.days, days) ||
    (type !== "close_out" && (!Number.isInteger(value) || value < 1 || value > 9999))
  )
    return null
  return {
    property_id: property,
    type,
    title: title.trim(),
    start_date,
    end_date,
    days: input.days,
    affected_channels,
    affected_room_types,
    ...(type === "close_out" ? {} : { value }),
  }
}
