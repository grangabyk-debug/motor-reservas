"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { supabase } from "../../../../lib/supabase"
import { catalog, allowedCodes } from "../../../../lib/distribution.mjs"
import ChannelHealthPanel from "./ChannelHealthPanel"
import DistributionRules from "./DistributionRules"
import s from "./channelHub.module.css"

const tabs = ["Canales", "Descubrir", "Cierres de ventas", "Inventario", "Moneda", "Configuración"]
const brand = (code) => catalog.find((c) => c.code === code)
async function send(path, property_id, extra = {}) {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session?.access_token) throw Error("Volvé a ingresar al PMS.")
  const res = await fetch("/api/integrations/channex/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
    body: JSON.stringify({ property_id, ...extra }),
  })
  const payload = await res.json().catch(() => null)
  if (!res.ok || !payload) throw Error(payload?.error || "No se pudo completar la operación.")
  return payload
}
function Mark({ item }) {
  return (
    <span className={s.mark} style={{ background: item.color }} aria-hidden="true">
      {item.mark}
    </span>
  )
}
function Dialog({ title, close, wide, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={s.dialog}
      data-wide={wide}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className={s.line}>
        <h3>{title}</h3>
        <button aria-label="Cerrar" onClick={close}>
          ×
        </button>
      </div>
      {children}
    </dialog>
  )
}
export default function ChannelHubPanel({ propertyId, property }) {
  const [tab, go] = useState(0),
    [state, set] = useState(null),
    [loading, load] = useState(true),
    [busy, work] = useState(false),
    [error, warn] = useState(""),
    [note, tell] = useState(""),
    [detail, view] = useState(null),
    [frame, show] = useState(""),
    [query, search] = useState(""),
    [region, filter] = useState(""),
    [revision, refresh] = useState(0)
  const canManage = ["owner", "manager"].includes(property?.role)
  const reload = useCallback(async () => {
    load(true)
    warn("")
    try {
      const results = await Promise.all([
        supabase
          .from("hotel_channel_hubs")
          .select("id,status,mode,external_property_id,allowed_channels,diagnostics")
          .eq("property_id", propertyId)
          .eq("provider", "channex")
          .maybeSingle(),
        supabase
          .from("hotel_channel_hub_mappings")
          .select("entity_type,local_key,external_id,hub_id")
          .eq("property_id", propertyId),
        supabase
          .from("hotel_room_types")
          .select("id,name")
          .eq("property_id", propertyId)
          .eq("active", true)
          .eq("online_bookable", true)
          .order("sort_order"),
        supabase
          .from("habitaciones")
          .select("room_type_id")
          .eq("property_id", propertyId)
          .eq("activa", true)
          .eq("online_bookable", true),
        supabase.from("property_settings").select("settings").eq("property_id", propertyId).maybeSingle(),
      ])
      if (results.some((x) => x.error)) throw Error("No se pudo leer la configuración de distribución del hotel.")
      const [hub, mapping, types, units, settings] = results.map((r) => r.data)
      const rooms = types.map((t) => {
        const mapped = (kind) =>
          mapping.find((m) => m.hub_id === hub?.id && m.local_key === t.id && m.entity_type === kind)?.external_id
        return {
          ...t,
          count: units.filter((u) => u.room_type_id === t.id).length,
          external_id: mapped("room_type"),
          rate: mapped("rate_plan"),
        }
      })
      const base = {
        hub,
        rooms,
        currency: settings?.settings?.pricing?.rate_currency || "ARS",
        channels: [],
        rules: [],
      }
      if (hub?.external_property_id && canManage) {
        try {
          Object.assign(base, await send("distribution", propertyId))
        } catch (e) {
          base.unverified = true
          warn(e.message)
        }
      }
      set(base)
      refresh((n) => n + 1)
    } catch (e) {
      warn(e.message)
      set(null)
    } finally {
      load(false)
    }
  }, [propertyId, canManage])
  useEffect(() => {
    reload()
  }, [reload])
  const { hub, rooms = [], currency, channels = [], rules = [], rulesUnavailable, unverified } = state || {}
  const codes = allowedCodes(hub?.allowed_channels),
    prepared = !!hub?.external_property_id
  const ready = rooms.some((r) => r.count > 0)
  const list = channels.map((c) => ({ ...c, name: c.title || brand(c.code)?.name }))
  const [connection,selectConnection]=useState("")
  const visible = catalog.filter(
    (c) =>
      codes.includes(c.code) &&
      (!connection||list.some(x=>x.code===c.code)===(connection==="linked")) &&
      c.name.toLowerCase().includes(query.toLowerCase().trim()) &&
      (!region || region === c.region),
  )
  function reset() {
    view(null)
    show("")
    warn("")
    tell("")
  }
  function change(index) {
    go(index)
    view(null)
    tell("")
  }
  async function connect(item, prepareOnly = false) {
    if (busy || !canManage) return
    work(true)
    warn("")
    tell("")
    try {
      if (!prepared || prepareOnly) {
        await send("provision", propertyId)
        await reload()
      }
      if (prepareOnly) {
        tell("Se actualizó el mapeo de categorías y tarifas.")
        return
      }
      const { iframe_url } = await send("session", propertyId, { channel: item?.code })
      if (!iframe_url) throw Error("No se pudo iniciar la conexión.")
      show(iframe_url)
    } catch (e) {
      warn(e.message)
    } finally {
      work(false)
    }
  }
  async function run(action, rule) {
    if (!canManage || busy) return false
    work(true)
    warn("")
    tell("")
    try {
      await send("distribution", propertyId, { action, rule })
      await reload()
      tell("El canal recibió la solicitud. Revisá el estado de sincronización.")
      return true
    } catch (e) {
      warn(e.message)
      return false
    } finally {
      work(false)
    }
  }
  const alert = error && (
    <div role="alert" className={s.alert}>
      {error}
    </div>
  )
  const discover = (
    <button className={s.gold} onClick={() => change(1)}>
      + Añadir canal
    </button>
  )
  const manage = (item) => (
    <button
      onClick={() => {
        reset()
        view(item)
      }}
    >
      Ver canal
    </button>
  )
  return (
    <div className={s.root}>
      <nav aria-label="Distribución">
        {tabs.map((name, i) => (
          <button key={name} aria-current={tab === i ? "page" : undefined} onClick={() => change(i)}>
            {name}
          </button>
        ))}
      </nav>
      {!detail && !frame && alert}
      {note && <p role="status">{note}</p>}
      {loading && !state ? (
        <p>Cargando distribución…</p>
      ) : !state ? (
        <button onClick={reload}>Reintentar</button>
      ) : (
        <>
          <div className={s.line}>
            <h2>{tabs[tab]}</h2>
            <div className={s.row}>
              {prepared && hub?.mode === "staging" && <small>Conexión de prueba</small>}
              <button disabled={loading || busy} onClick={reload}>
                {loading ? "Actualizando…" : "Actualizar"}
              </button>
              {tab === 0 && canManage && discover}
            </div>
          </div>
          {tab === 0 && (
            <>
              {(hub?.status === "error" || unverified) && (
                <button onClick={() => change(5)}>Revisar errores de conexión →</button>
              )}
              <section className={s.box}>
                {!canManage ? (
                  <p>La administración de conexiones requiere permisos de gestión.</p>
                ) : unverified ? (
                  <p>No se pudo verificar el estado de los canales.</p>
                ) : !list.length ? (
                  <div className={s.empty}>
                    <div className={s.logos}>
                      {catalog
                        .filter((c) => codes.includes(c.code))
                        .slice(0, 3)
                        .map((c) => (
                          <Mark key={c.code} item={c} />
                        ))}
                    </div>
                    <h3>Todavía no hay canales conectados</h3>
                    <p>
                      Elegí dónde querés vender y vinculá las habitaciones y tarifas de{" "}
                      {property?.name || "tu alojamiento"}.
                    </p>
                    <button onClick={() => change(1)}>Descubrir canales →</button>
                  </div>
                ) : (
                  list.map((c) => (
                    <article className={s.line} key={c.id}>
                      <div className={s.row}>
                        <Mark item={brand(c.code)} />
                        <div>
                          <b>{c.name}</b>
                          <p>{c.shared ? "Conexión compartida" : c.mapped + (c.mapped===1?" tarifa vinculada":" tarifas vinculadas")}</p>
                        </div>
                      </div>
                      <span className={s.badge} data-ok={c.active}>
                        {c.active ? "Activo" : c.mapped === 0 ? "Listo para mapear" : "Inactivo"}
                      </span>
                      <div className={s.row}>
                        <button onClick={() => view(brand(c.code))}>Guía</button>
                        {c.active&&!c.shared&&<button disabled={busy||loading} onClick={()=>{
                          if(window.confirm("¿Desactivar "+c.name+"? Se interrumpirá la sincronización. Para dejar de vender, pausá también el anuncio en la extranet.")) run("deactivate",{id:c.id})
                        }}>Desactivar</button>}
                        <button disabled={busy} onClick={() => connect(brand(c.code))}>
                          {c.mapped === 0 ? "Completar mapeado" : "Administrar"}
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </section>
              {!!list.length && (
                <p>
                  Desactivar una conexión no retira el inventario ya enviado. Para dejar de vender, revisá también la
                  extranet del canal.
                </p>
              )}
            </>
          )}
          {tab === 1 && (
            <>
              <div className={s.row}>
                <input
                  type="search"
                  aria-label="Nombre del canal"
                  placeholder="Buscar por nombre del canal"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <select aria-label="Región" value={region} onChange={(e) => filter(e.target.value)}>
                  <option value="">Todas las regiones</option>
                  <option>Global</option>
                  <option>Latinoamérica</option>
                </select>
                {canManage&&!unverified&&<select aria-label="Estado del canal" value={connection} onChange={e=>selectConnection(e.target.value)}>
                  <option value="">Todos los estados</option><option value="linked">Vinculados</option><option value="available">Sin vincular</option>
                </select>}
                <button
                  onClick={() => {
                    search("")
                    filter("")
                    selectConnection("")
                  }}
                >
                  Limpiar filtros
                </button>
              </div>
              <div className={s.grid}>
                {visible.map((c) => (
                  <article key={c.code} className={s.box}>
                    <Mark item={c} />
                    <h3>{c.name}</h3>
                    <p>{c.region} · Conexión API</p>
                    {manage(c)}
                  </article>
                ))}
              </div>
              {!visible.length && <p>No hay canales que coincidan con tu búsqueda.</p>}
            </>
          )}
          {tab === 3 && (
            <section className={s.box}>
              <h3>Inventario para distribución</h3>
              {rooms.map((r) => (
                <div className={s.line} key={r.id}>
                  <b>{r.name}</b>
                  <span>{r.count} {r.count===1?"unidad":"unidades"}</span>
                  <span>{r.external_id && r.rate ? "Categoría y tarifa vinculadas" : "Pendiente de mapeo"}</span>
                </div>
              ))}
              {!ready && <p>Configurá categorías con unidades habilitadas para venta online.</p>}
            </section>
          )}
          {[2, 3].includes(tab) && (
            <DistributionRules
              key={tab}
              inventory={tab === 3}
              channels={list}
              rooms={rooms}
              rules={rules}
              unavailable={rulesUnavailable || unverified}
              run={run}
              busy={busy}
              discover={() => change(0)}
              canManage={canManage}
            />
          )}
          {tab === 4 && (
            <section className={s.box}>
              <h3>Moneda del alojamiento · {currency}</h3>
              <p>Revisá la moneda acordada con cada canal antes de enviar tarifas.</p>
              {list.map((c) => (
                <div className={s.line} key={c.id}>
                  <b>{c.name}</b>
                  <span>{c.currency || "Sin informar"}</span>
                  <button onClick={() => connect(brand(c.code))}>Administrar</button>
                </div>
              ))}
              {!list.length && <button onClick={() => change(0)}>Ir a Canales</button>}
            </section>
          )}
          {tab === 5 && (
            <>
              <section className={s.box}>
                <h3>Distribución de {property?.name || "tu alojamiento"}</h3>
                <p>
                  {prepared ? "Alojamiento vinculado" : "Pendiente de preparación"} ·{" "}
                  {rooms.filter((r) => r.rate && r.external_id).length} de {rooms.length} categorías con tarifa
                  vinculada
                </p>
                {canManage && (
                  <div className={s.row}>
                    <button
                      disabled={!ready || busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            "¿Preparar las categorías y tarifas para su distribución? Esto crea los vínculos externos, sin activar ventas.",
                          )
                        )
                          connect(null, true)
                      }}
                    >
                      {prepared ? "Actualizar mapeo" : "Preparar distribución"}
                    </button>
                    {prepared && <button onClick={() => connect(null)}>Administrar canales</button>}
                  </div>
                )}
              </section>
            </>
          )}
          {[0, 5].includes(tab) && (
            <ChannelHealthPanel
              key={revision}
              propertyId={propertyId}
              prepared={prepared}
              canManage={canManage}
              onOpenManager={() => connect(null)}
            />
          )}
        </>
      )}
      {(frame || detail) && (
        <Dialog
          wide={!!frame}
          title={detail?.name || "Administrar canales"}
          close={() => {
            if (!busy) {
              const sync = !!frame
              reset()
              if (sync) reload()
            }
          }}
        >
          {alert}
          {frame ? (
            <iframe title="Gestión del canal" src={frame} referrerPolicy="no-referrer" />
          ) : (
            <>
              <div className={s.row}>
                <Mark item={detail} />
                <b>
                  {detail.name} · {detail.region}
                </b>
              </div>
              <ol>
                <li>{detail.guide}</li>
                <li>Mapeá cada categoría con su equivalente y seleccioná las tarifas correspondientes.</li>
                <li>Verificá moneda, ocupación y restricciones antes de activar las ventas.</li>
              </ol>
              <p>
                {ready
                  ? prepared
                    ? "Alojamiento preparado para el mapeo."
                    : "Al continuar se prepararán las categorías y tarifas del alojamiento."
                  : "Primero habilitá habitaciones para venta online."}
              </p>
              {canManage && (
                <button className={s.gold} disabled={!ready || busy || loading} onClick={() => connect(detail)}>
                  {busy ? "Conectando…" : list.some((c) => c.code === detail.code) ? "Administrar" : "Habilitar canal"}
                </button>
              )}
            </>
          )}
        </Dialog>
      )}
    </div>
  )
}
