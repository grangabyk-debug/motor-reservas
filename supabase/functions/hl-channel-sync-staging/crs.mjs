const trialNames = Object.freeze({
  ABB: "Airbnb",
  EXP: "Expedia",
  AGO: "Agoda",
  CTP: "CTrip",
  HWL: "Hostelworld",
  WEB: "WebBeds",
  HOP: "Hopper",
  TRK: "Traveloka",
  HPC: "Hipcamp",
  GHA: "GoogleHotelARI",
})

// Only in the staging worker, after checking all channels are disabled.
// The database additionally requires an unexpired, property-specific enrolment.
export function simulatedSource(row) {
  const a = row?.attributes
  const match = /^([A-Z]{3})-([0-9]{6,16})$/.exec(a?.unique_id || "")
  if (!match || a.channel_id != null || row.relationships?.channel?.data != null ||
      String(a.ota_reservation_code) !== match[2] || a.notes !== "HLQA-" + match[2] ||
      a.customer?.surname !== "Simulacion" || a.customer?.name !== "Prueba") return null
  const expected = trialNames[match[1]]
  return expected && typeof a.ota_name === "string" && a.ota_name.toLowerCase() === expected.toLowerCase() ? match[1] : null
}

export function normalizeCrs(row, property, allowTrial=false) {
  const a = row?.attributes
  if (!property || a?.property_id !== property) return null
  const simulation = allowTrial && simulatedSource(row)
  if (!simulation && !/^OFL-[a-zA-Z0-9._-]{1,90}$/.test(a.unique_id || "")) return null
  if (!/^[a-f0-9-]{36}$/i.test(row.id) || !a.booking_id || !Number.isFinite(Date.parse(a.inserted_at)) ||
      !["new","modified","cancelled"].includes(a.status)) throw Error("revision")
  const event = {property, revision:row.id, booking:a.booking_id, code:a.unique_id, status:a.status, time:a.inserted_at}
  if (simulation) event.simulation=simulation
  if (a.status === "cancelled") return event
  const room = a.rooms?.[0]
  if (a.rooms?.length !== 1 || !room?.room_type_id || !room.rate_plan_id ||
      a.services?.length || a.deposits?.length || a.payment_collect === "ota" || a.guarantee ||
      room.taxes?.some(t=>!t.is_inclusive && Number(t.total_price)) || room.services?.length ||
      Number(room.occupancy?.children || 0) || Number(room.occupancy?.infants || 0)) throw Error("unsupported")
  const arrival = room.checkin_date || a.arrival_date, departure = room.checkout_date || a.departure_date
  const nights = (Date.parse(departure)-Date.parse(arrival))/86400000
  const rates = Object.values(room.days || {}).map(Number)
  const amount = Number(a.amount ?? room.amount)
  if (!rates.length || rates.length !== nights || !rates.every(v=>v>0 && v===rates[0]) ||
      !Number.isFinite(amount) || Math.abs(rates[0]*nights-amount)>0.001) throw Error("price")
  return {...event, arrival, departure, room:room.room_type_id, plan:room.rate_plan_id,
    guests:Number(room.occupancy?.adults), currency:a.currency, amount,
    guest:[a.customer?.name,a.customer?.surname].filter(Boolean).join(" ").trim().slice(0,100)}
}
export async function receiveCrs(rows, property, persist, acknowledge, allowTrial=false) {
  let count=0
  for (const row of rows) {
    const event=normalizeCrs(row,property,allowTrial)
    if (!event) continue
    const result=await persist(event)
    if (!result?.id) throw Error("storage")
    await acknowledge(event.revision)
    count++
  }
  return count
}
