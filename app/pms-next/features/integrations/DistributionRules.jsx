"use client"
import { useState } from "react"
import { days, types } from "../../../../lib/distribution.mjs"
import s from "./channelHub.module.css"
const date = (value) => (value ? value.split("-").reverse().join("/") : "Sin fecha de fin")
export default function DistributionRules({
  inventory,
  header,
  refreshButton,
  channels,
  rooms,
  rules,
  unavailable,
  run,
  busy,
  discover,
  canManage,
}) {
  const [form, set] = useState(null)
  const patch = (change) => set((prev) => ({ ...prev, ...change }))
  const selected = rules.filter((r) => (inventory ? r.type !== "close_out" : r.type === "close_out"))
  const choose = (key, label, options) => (
    <fieldset>
      <legend>{label}</legend>
      {options.map((o) => (
        <label key={o.id}>
          <input
            type="checkbox"
            checked={form[key].includes(o.id)}
            onChange={(e) => patch({ [key]: e.target.checked ? [...form[key], o.id] : form[key].filter((id) => id !== o.id) })}
          />
          {o.name}
        </label>
      ))}
    </fieldset>
  )
  function start(r) {
    set(
      r
        ? { ...r, start_date: r.start_date || "", end_date: r.end_date || "", days: r.days?.length ? r.days : days }
        : {
            title: "",
            type: inventory ? "max_availability" : "close_out",
            value: 1,
            start_date: "",
            end_date: "",
            affected_channels: [],
            affected_room_types: [],
            days,
          },
    )
  }
  async function submit(action, r) {
    if (
      !window.confirm(
        action === "delete"
          ? "¿Eliminar esta regla? El canal puede volver a ofrecer habitaciones."
          : "¿Enviar esta regla a los canales seleccionados? La venta directa conserva su disponibilidad.",
      )
    )
      return
    if (await run(action, r)) set(null)
  }
  const available = channels.filter((c) => !c.shared)
  const mapped = rooms.filter((r) => r.external_id).map((r) => ({ id: r.external_id, name: r.name }))
  const name = (list, ids) =>
    list
      .filter((c) => ids.includes(c.id))
      .map((c) => c.name)
      .join(", ")
  return (
    <section className={inventory ? s.box : s.rules}>
      <div className={s.line}>
        {inventory ? <h3>Asignación de inventario</h3> : header}
        <div className={s.row}>
          {!inventory && refreshButton}
          {canManage && !form && !unavailable && !!available.length && !!mapped.length && (
            <button className={s.gold} onClick={() => start()}>
              + {inventory ? "Añadir regla" : "Añadir cierre"}
            </button>
          )}
        </div>
      </div>
      <p>
        {inventory
          ? "Sin reglas de cupo se ofrece el inventario disponible hasta la última habitación, sujeto a los cierres y restricciones. Podés limitarlo por categoría o reservar unidades para venta directa."
          : "Pausá las ventas en canales y fechas específicas. El motor propio y recepción mantienen su disponibilidad."}
      </p>
      {!canManage ? (
        <p>La gestión requiere permisos de administración.</p>
      ) : unavailable ? (
        <p role="alert">No se pudieron consultar las reglas. Actualizá el estado de los canales.</p>
      ) : !available.length || !mapped.length ? (
        <div className={s.empty}>
          {!inventory && (
            <>
              <span aria-hidden="true" style={{ fontSize: 32 }}>
                ⚙
              </span>
              <h3>Todavía no configuraste cierres de ventas</h3>
            </>
          )}
          <b>Primero vinculá un canal y mapeá las habitaciones.</b>
          <button className={s.gold} onClick={discover}>
            Ver canales
          </button>
        </div>
      ) : form ? (
        <form
          className={s.form}
          onSubmit={(e) => {
            e.preventDefault()
            submit(form.id ? "update" : "create", form)
          }}
        >
          <label>
            Nombre
            <input autoFocus required maxLength={100} value={form.title} onChange={(e) => patch({ title: e.target.value })} />
          </label>
          {inventory && (
            <>
              <label>
                Asignación
                <select value={form.type} onChange={(e) => patch({ type: e.target.value })}>
                  <option value="max_availability">Cupo máximo por categoría</option>
                  <option value="availability_offset">Reservar para venta directa</option>
                </select>
              </label>
              <label>
                Unidades
                <input
                  type="number"
                  min={1}
                  max={9999}
                  required
                  value={form.value || ""}
                  onChange={(e) => patch({ value: Number(e.target.value) })}
                />
              </label>
            </>
          )}
          <div className={s.row}>
            <label>
              Desde
              <input required type="date" value={form.start_date} onChange={(e) => patch({ start_date: e.target.value })} />
            </label>
            <label>
              Hasta inclusive
              <input
                required
                type="date"
                min={form.start_date}
                value={form.end_date}
                onChange={(e) => patch({ end_date: e.target.value })}
              />
            </label>
          </div>
          {inventory && (
            <div className={s.row}>
              {[1, 2].map((n) => (
                <button
                  type="button"
                  key={n}
                  disabled={!form.start_date}
                  onClick={() => {
                    const d = new Date(form.start_date)
                    d.setUTCFullYear(d.getUTCFullYear() + n)
                    d.setUTCDate(d.getUTCDate() - 1)
                    patch({ end_date: d.toISOString().slice(0, 10) })
                  }}
                >
                  Desde el inicio · {n === 1 ? "1 año" : "2 años"}
                </button>
              ))}
            </div>
          )}
          {choose(
            "days",
            "Días de la semana",
            days.map((id, i) => ({ id, name: ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"][i] })),
          )}
          {choose("affected_channels", "Canales", available)}
          {choose("affected_room_types", "Categorías", mapped)}
          <div className={s.row}>
            <button type="button" disabled={busy} onClick={() => set(null)}>
              Cancelar
            </button>
            <button
              className={s.gold}
              disabled={
                busy ||
                !form.title.trim() ||
                !form.affected_channels.length ||
                !form.affected_room_types.length ||
                !form.days.length
              }
            >
              Guardar y enviar
            </button>
          </div>
        </form>
      ) : !selected.length ? (
        <div className={s.empty}>
          <h3>{inventory ? "Sin límites de cupo configurados" : "Todavía no configuraste cierres de ventas"}</h3>
          <button className={s.gold} onClick={() => start()}>
            {inventory ? "Personalizar cupo" : "Añadir cierre"}
          </button>
        </div>
      ) : (
        selected.map((r) => (
          <article className={s.line} key={r.id}>
            <div>
              <b>{r.title}</b>
              <p>
                {types[r.type]} {r.value ?? ""} · {date(r.start_date)} — {date(r.end_date)}
              </p>
              <small>
                {name(available, r.affected_channels)} · {name(mapped, r.affected_room_types)}
              </small>
            </div>
            <div className={s.row}>
              <button disabled={busy} onClick={() => start(r)}>
                Editar
              </button>
              <button disabled={busy} onClick={() => submit("delete", r)}>
                Eliminar
              </button>
            </div>
          </article>
        ))
      )}
    </section>
  )
}
