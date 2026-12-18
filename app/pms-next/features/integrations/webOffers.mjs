export function publicPromotions(data, today) {
  if (!data.booking_enabled || !Array.isArray(data.vouchers)) return []
  return data.vouchers.filter(
    (v) =>
      v?.name &&
      v.visibility?.booking_engine !== false &&
      v.visibility?.website !== false &&
      (v.validity_mode === "unlimited" ||
        ((!v.valid_from || v.valid_from <= today) && (!v.valid_to || v.valid_to >= today))),
  )
}
export function categoryOffers(snapshot, type) {
  if (!snapshot) return null
  const offers = snapshot.rooms.filter((o) => o.type === type)
  const totals = offers
    .map((o) => o.total)
    .filter((v) => v != null && v !== "")
    .map(Number)
    .filter((v) => Number.isFinite(v) && v >= 0)
  return {
    available: offers.length > 0,
    from: totals.length ? Math.min(...totals) : null,
    plans: [...new Set(offers.filter((o) => o.rate_plan_id && o.rate_plan_name).map((o) => o.rate_plan_name))],
  }
}
