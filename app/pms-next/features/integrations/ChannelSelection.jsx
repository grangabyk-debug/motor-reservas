import s from "./channelHub.module.css"
export function remoteRoom(inventory, row) {
  return inventory?.rooms.find((x) => String(x.id) === row?.room)
}
export function remotePlan(inventory, row) {
  return remoteRoom(inventory, row)?.rates.find((p) => String(p.id) === row?.plan)
}
export function possible(r, p) {
  return p?.occupancies.filter((n) => n <= Number(r.adults || r.capacity || 1)) || []
}
export function Selection({ inventory, r, row = {}, update, step }) {
  const room = remoteRoom(inventory, row)
  const plan = remotePlan(inventory, row)
  const occupancies = possible(r, plan)
  if (step === 2)
    return (
      <select
        aria-label={"Categoría " + r.name}
        value={row.room || ""}
        onChange={(e) => update(r, { room: e.target.value, plan: "", occupancy: 0, adjust: undefined })}
      >
        <option value="">Sin vincular</option>
        {inventory.rooms.map((x) => (
          <option key={x.id} value={x.id} disabled={!x.rates.some((p) => possible(r, p).length)}>
            {x.title} · {x.id}
          </option>
        ))}
      </select>
    )
  return (
    <div className={s.row}>
      <select
        aria-label={"Plan " + r.name}
        value={row.plan || ""}
        onChange={(e) => {
          const plan = room.rates.find((p) => String(p.id) === e.target.value)
          const options = possible(r, plan)
          update(r, { plan: e.target.value, occupancy: options.length ? Math.max(...options) : 0 })
        }}
      >
        <option value="">Seleccioná un plan</option>
        {room.rates.map((p) => (
          <option key={p.id} value={p.id} disabled={!possible(r, p).length}>
            {p.title} · {p.id}
          </option>
        ))}
      </select>
      {plan && (
        <label>
          Ocupación BAR{" "}
          <select
            aria-label={"Ocupación " + r.name}
            value={row.occupancy}
            onChange={(e) => update(r, { occupancy: Number(e.target.value) })}
          >
            {occupancies.map((n) => (
              <option value={n} key={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}
