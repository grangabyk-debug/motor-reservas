import { usesHotelIdWizard } from "../../../../lib/distribution.mjs"
import { useState } from "react"
import s from "./channelHub.module.css"
export const info = {
  CTP: [
    "Trip.com distribuye habitaciones a viajeros internacionales. Comprobá el código del hotel y si la tarifa incluye impuestos.",
    "Hoteles",
    "Agencia online",
  ],
  HWL: [
    "Hostelworld reúne hostels y viajeros independientes. Revisá las camas disponibles, la estadía mínima y los impuestos.",
    "Hostels",
    "Agencia online",
  ],
  WEB: [
    "WebBeds distribuye inventario a agencias y operadores. Revisá las tarifas acordadas, el cupo y la estadía mínima.",
    "Hoteles",
    "Mayorista",
  ],
  HOP: [
    "Hopper permite distribuir tarifas de hotel. Esta conexión corresponde a hoteles y tiene condiciones de cobro propias.",
    "Hoteles",
    "Agencia online",
  ],
  TRK: [
    "Traveloka ofrece alojamiento en especial a viajeros del sudeste asiático. Revisá la moneda y los impuestos de cada plan.",
    "Hoteles",
    "Agencia online",
  ],
  HPC: [
    "Hipcamp conecta campings, cabañas y alojamientos al aire libre. Verificá las unidades y la capacidad de cada anuncio.",
    "Al aire libre",
    "Agencia online",
  ],
  GHA: [
    "Google muestra precios y disponibilidad y deriva al viajero a una página de reservas. Revisá el destino antes de publicar.",
    "Hoteles",
    "Metabuscador",
  ],
  AGO: [
    "Agoda conecta alojamientos con viajeros internacionales, con especial presencia en Asia y el Pacífico. Revisá las tarifas y la moneda en YCS.",
    "Hoteles",
    "Agencia online",
  ],
  ABB: [
    "Airbnb permite ofrecer habitaciones privadas y alojamientos completos. Cada anuncio se vincula con una categoría de tu inventario.",
    "Alquileres",
    "Alquiler vacacional",
  ],
  BDC: [
    "Booking.com reúne hoteles, hosterías y departamentos. Vinculá las categorías y los planes tarifarios que ofrecés en la extranet.",
    "Ambos",
    "Agencia online",
  ],
  EXP: [
    "Expedia permite vender estadías y participar en paquetes de viaje. Usá los datos del establecimiento registrados en Partner Central.",
    "Hoteles",
    "Agencia online",
  ],
  DDC: [
    "Integración directa en preparación. Probá tarifas, cupos y reservas del alojamiento en una simulación con las ventas cerradas.",
    "Hoteles",
    "Agencia online",
  ],
}
export function Mark({ item }) {
  const c = item.code
  return (
    <span
      className={s.mark}
      aria-hidden="true"
      style={{ background: c === "EXP" ? "#ffdc39" : c === "AGO" ? "white" : c === "ABB" ? "#ff5964" : item.color }}
    >
      {c === "AGO" ? (
        <span style={{ font: "13px Arial", color: "#263249" }}>
          agoda
          <span style={{ display: "block", lineHeight: "7px" }}>
            {["#e34749", "#e7ab28", "#39ab69", "#7551b0", "#3784d7"].map((color) => (
              <i key={color} style={{ color }}>
                ●
              </i>
            ))}
          </span>
        </span>
      ) : c === "ABB" ? (
        <svg width="75%" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M16 24C10 31 2 29 5 21L12 6Q16 -1 20 6L27 21C30 29 22 31 16 24C5 10 27 10 16 24Z" />
        </svg>
      ) : c === "EXP" ? (
        <svg width="28" viewBox="0 0 28 28" stroke="#15244a" strokeWidth="4" fill="none"><path d="M5 23L22 6M5 6H22V23"/></svg>
      ) : c === "BDC" ? (
        <span>
          B<span style={{ color: "#55bfed" }}>.</span>
        </span>
      ) : (
        item.mark
      )}
    </span>
  )
}
export function State({ channel: c }) {
  return (
    <span className={s.state} style={{ "--dot": c?.active ? "#2eb898" : c?.mapped === 0 ? "#efb626" : "#8794a3" }}>
      {c?.active ? "Habilitado" : c?.mapped === 0 ? "Listo para mapear" : c ? "Inactivo" : "Sin configurar"}
    </span>
  )
}
export function Connections({ list, open, connect, run, busy }) {
  return (
    <div className={s.list}>
      {list.map((c) => (
        <div className={s.connection} key={c.id}>
          <div className={s.row}>
            <Mark item={c.item} />
            <b>
              {c.name}
              {c.shared ? " · Compartido" : ""}
            </b>
          </div>
          <State channel={c} />
          <button
            style={{ borderColor: c.active ? "#2eb898" : c.mapped === 0 ? "#efb626" : undefined }}
            disabled={busy}
            onClick={() => (c.mapped === 0 && usesHotelIdWizard(c.code) && !c.shared && !c.active ? open(c.item, c, 1) : connect(c.item))}
          >
            {c.mapped === 0 ? "Completar mapeo" : "Administrar"}
          </button>
          <details
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false
            }}
          >
            <summary aria-label={"Opciones de " + c.name}>⋮</summary>
            <div>
              <button onClick={() => open(c.item, c, -1)}>Guía de configuración</button>
              {c.active && !c.shared && (
                <button
                  style={{ color: "#c23341" }}
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "¿Desactivar " +
                          c.name +
                          "? Se interrumpirá la sincronización. Para dejar de vender, pausá también el anuncio en la extranet.",
                      )
                    )
                      run("deactivate", { id: c.id })
                  }}
                >
                  Desactivar
                </button>
              )}
            </div>
          </details>
        </div>
      ))}
    </div>
  )
}
export function Directory({ items, list, open, verified }) {
  const [f, set] = useState({}),
    [legend, toggle] = useState(false)
  const field = (key, label, opts) => (
    <select aria-label={label} value={f[key] || ""} onChange={(e) => set({ ...f, [key]: e.target.value })}>
      <option value="">{label}</option>
      {opts.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </select>
  )
  const options = (index) => [...new Set(items.map((item) => info[item.code][index]))].sort((a, b) => a.localeCompare(b, "es"))
  const linked = (c) => list.find((x) => x.code === c.code && x.active) || list.find((x) => x.code === c.code)
  const visible = items
    .filter(
      (c) =>
        (!f.q || c.name.toLowerCase().includes(f.q.trim().toLowerCase())) &&
        (!f.prop || (info[c.code][1] === f.prop || (info[c.code][1] === "Ambos" && ["Hoteles", "Alquileres"].includes(f.prop)))) &&
        (!f.region || f.region === c.region) &&
        (!f.kind || info[c.code][2] === f.kind) &&
        (!verified || !f.state || !!linked(c) === (f.state === "Vinculados")),
    )
    .sort((a, b) => a.name.localeCompare(b.name))
  return (
    <>
      <label className={s.search}>
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="8" cy="8" r="6" />
          <path d="M13 13L18 18" />
        </svg>
        <input
          type="search"
          placeholder="Buscar por nombre del canal"
          aria-label="Nombre del canal"
          value={f.q || ""}
          onChange={(e) => set({ ...f, q: e.target.value })}
        />
      </label>
      <div className={s.filters}>
        {field("prop", "Tipo de propiedad", [...new Set(["Hoteles", "Alquileres", ...options(1).filter((x) => x !== "Ambos")])])}
        {field("region", "Regiones", ["Global", "Latinoamérica"])}
        {field("kind", "Tipo de canal", options(2))}
        {verified && field("state", "Estado", ["Vinculados", "Sin vincular"])}
        <button onClick={() => set({})}>Restablecer todo</button>
        <button aria-expanded={legend} onClick={() => toggle(!legend)}>
          ⓘ Leyenda
        </button>
      </div>
      {legend && (
        <p className={s.info}>
          Destacado indica una sugerencia del catálogo. Verde indica un canal activo, amarillo un mapeo pendiente y gris una
          conexión inactiva. Los filtros orientan la búsqueda según el tipo de alojamiento.
        </p>
      )}
      <div className={s.grid}>
        {visible.map((c) => (
          <button key={c.code} aria-label={"Ver canal " + c.name} className={s.tile} onClick={() => open(c, linked(c))}>
            <span className={s.line}>
              <Mark item={c} />
              {linked(c) ? (
                <State channel={linked(c)} />
              ) : (
                c.code === "DDC" ? <span className={s.feature}>API directa · Prueba</span> :
                ["AGO", "ABB", "BDC"].includes(c.code) && <span className={s.feature}>Destacado</span>
              )}
            </span>
            <strong>
              {c.name}
              {c.code === "ABB" ? " (API)" : ""}
            </strong>
            <span>{info[c.code][0]}</span>
          </button>
        ))}
      </div>
      {!visible.length && <p>No hay canales que coincidan con tu búsqueda.</p>}
    </>
  )
}
