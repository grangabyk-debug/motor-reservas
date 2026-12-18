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
    "La conexión directa necesita el acceso de pruebas que asigna Despegar al PMS y la autorización de tu alojamiento.",
  ],
  [
    "AGO",
    "Agoda",
    "Ag",
    "#4161bc",
    "Global",
    "Verificá el ID del hotel y la configuración del proveedor de conectividad en YCS.",
  ],
  [
    "CTP",
    "Trip.com (CTrip)",
    "T",
    "#1958cc",
    "Global",
    "En eBooking, revisá Tarifas y disponibilidad → Conectividad. Verificá la autorización de Channex y el código del hotel.",
  ],
  [
    "HWL",
    "Hostelworld",
    "H",
    "#bd411c",
    "Global",
    "Pedí a Hostelworld que habilite Channex. Usá el ID que te asignen y revisá si vendés camas o habitaciones completas.",
  ],
  [
    "WEB",
    "WebBeds",
    "W",
    "#183b66",
    "Global",
    "Verificá el contrato directo con WebBeds, la autorización de Channex y el código de la propiedad.",
  ],
  [
    "HOP",
    "Hopper",
    "H",
    "#bb314a",
    "Global",
    "Confirmá el acuerdo de Hopper Hotels y el cobro con tarjeta virtual. Seleccioná los planes habilitados y revisá las condiciones de cancelación del contrato.",
  ],
  [
    "TRK",
    "Traveloka",
    "T",
    "#00649d",
    "Global",
    "Verificá el código de la propiedad en Traveloka, los impuestos incluidos en la tarifa y la regla de estadía máxima.",
  ],
  [
    "HPC",
    "Hipcamp",
    "H",
    "#14644c",
    "Global",
    "Confirmá el código que te asignó Hipcamp y relacioná cada tipo de unidad con el anuncio que corresponda.",
  ],
  [
    "GHA",
    "Google Hotel Search",
    "G",
    "#2858aa",
    "Global",
    "Verificá nombre, dirección y ubicación del hotel. La cuenta de Channex usa su página de reservas. Para dirigir al motor propio necesitás tu cuenta de Hotel Center.",
  ],
].map(([code, name, mark, color, region, guide]) => ({ code, name, mark, color, region, guide }))
export function allowedCodes(list) {
  return catalog.map((x) => x.code).filter((code) => list == null || (Array.isArray(list) && list.includes(code)))
}
// The five-step mapper only understands the channels with a numeric hotel_id.
// Other channels use the property-scoped Channex setup inside the PMS.
export const usesHotelIdWizard = (code) => ["BDC", "AGO", "EXP"].includes(code)
export const channexCodes = (list) => allowedCodes(list).filter(code => code !== "DDC")
export const adapters = {
  BDC: "BookingCom", EXP: "Expedia", AGO: "Agoda", ABB: "Airbnb",
  CTP: "CTrip",
  HWL: "Hostelworld",
  WEB: "WebBeds",
  HOP: "Hopper",
  TRK: "Traveloka",
  HPC: "Hipcamp",
  GHA: "GoogleHotelARI",
}
export function scopedChannels(rows, property, codes) {
  return rows.flatMap(({ id, attributes: a }) => {
    const code = codes.filter(k=>k!=="DDC").find(key => key === a?.channel || adapters[key] === a?.channel || (key === "ABB" && a?.channel === "AirBNB"))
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
