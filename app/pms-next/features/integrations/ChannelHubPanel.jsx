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
  const res = await fetch(path === "despegar" ? "/api/integrations/despegar/sandbox" : "/api/integrations/channex/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
    body: JSON.stringify({ property_id, ...extra }),
  })
  const payload = await res.json().catch(() => null)
  if (!res.ok || !payload) throw Error(payload?.error || "No se pudo completar la operación.")
  return payload
}
import { Mark, State, Connections, Directory } from "./ChannelDirectory"
import SandboxStatus from "./SandboxStatus"
import ChannelSetup from "./ChannelSetup"
import DespegarSetup from "./DespegarSetup"
function Dialog({ title, detail, close, wide, children }) {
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
        <div className={s.row}>
          {detail && <Mark item={detail.item} />}
          <h3>{title}</h3>
          {detail && (detail.item.code === "DDC" ? <span className={s.badge}>Sin publicación</span> : <State channel={detail.channel} />)}
        </div>
        <button aria-label="Cerrar" onClick={close}>
          ×
        </button>
      </div>
      {children}
    </dialog>
  )
}
export default function ChannelHubPanel(props) {
  return <Hub key={props.propertyId} {...props} />
}
function Hub({ propertyId, property }) {
  const [tab, go] = useState(0),
    [state, set] = useState(null),
    [loading, load] = useState(true),
    [busy, work] = useState(false),
    [error, warn] = useState(""),
    [note, tell] = useState(""),
    [detail, view] = useState(null),
    [frame, show] = useState(""),
    [conversion, convert] = useState(false),
    [amount, price] = useState(""),
    [factor, rate] = useState(""),
    [revision, refresh] = useState(0)
  const canManage = ["owner", "manager"].includes(property?.role)
  const opened = useRef(false)
  const direct = detail?.item.code === "DDC"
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
        supabase.from("hotel_channel_hub_mappings").select("entity_type,local_key,external_id,hub_id").eq("property_id", propertyId),
        supabase
          .from("hotel_room_types")
          .select("id,name,base_price,capacity,adults")
          .eq("property_id", propertyId)
          .eq("active", true)
          .eq("online_bookable", true)
          .order("sort_order"),
        supabase.from("habitaciones").select("room_type_id").eq("property_id", propertyId).eq("activa", true).eq("online_bookable", true),
        supabase.from("property_settings").select("settings").eq("property_id", propertyId).maybeSingle(),
      ])
      if (results.some((x) => x.error)) throw Error("No se pudo leer la configuración de distribución del hotel.")
      const [hub, mapping, types, units, settings] = results.map((r) => r.data)
      const rooms = types.map((t) => {
        const mapped = (kind) => mapping.find((m) => m.hub_id === hub?.id && m.local_key === t.id && m.entity_type === kind)?.external_id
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
      const params = new URLSearchParams(location.search)
      const directEntry = !opened.current && params.get("distribution")==="discover" && params.get("channel")==="DDC" &&
        allowedCodes(hub?.allowed_channels).includes("DDC")
      if (directEntry) base.deferOtherChannels = true
      if (!directEntry && hub?.external_property_id && canManage) {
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
  useEffect(() => {
    if (direct || state?.deferOtherChannels || process.env.NEXT_PUBLIC_VERCEL_ENV !== "preview" || !canManage ||
        hub?.mode !== "staging" || hub?.status !== "staging" || !hub.diagnostics?.automatic) return
    const run = () => send("sync", propertyId).catch(() => {})
    run()
    const timer = setInterval(run, 60000)
    return () => clearInterval(timer)
  }, [propertyId, hub?.id, hub?.mode, hub?.status, canManage, direct, state?.deferOtherChannels])
  const ready = rooms.some((r) => r.count > 0)
  const list = channels.map((c) => ({ ...c, item: brand(c.code), name: c.title || brand(c.code)?.name }))
  const items = catalog.filter((c) => codes.includes(c.code))
  function open(item, channel, initial = 0) {
    view({ item, channel, initial })
  }
  useEffect(() => {
    if (!state || opened.current) return
    opened.current = true
    const params = new URLSearchParams(location.search)
    if (params.has("channel_health")) go(5)
    if (params.get("distribution") === "discover") {
      go(1)
      const item = items.find((c) => c.code === params.get("channel"))
      if (item)
        open(
          item,
          list.find((c) => c.code === item.code),
        )
    }
  }, [state])
  const issue = hub?.status === "error" || unverified
  const active = list.some((c) => c.active)
  const status = issue
    ? "Sin verificar"
    : !canManage
      ? "Acceso limitado"
      : active
        ? "Habilitada"
        : prepared
          ? "Sin canales activos"
          : "Sin vincular"
  const title = [
    canManage && !unverified ? "Mis canales (" + list.length + ")" : "Mis canales",
    "Descubrir canales",
    "Cierres de ventas",
    "Distribución de canales",
    "Distribución de canales",
    "Configuración",
  ][tab]
  const header = (
    <div>
      <h3>{title}</h3>
      <small>
        Estado de distribución · <b style={{ color: active && !issue ? "#18846b" : undefined }}>{status}</b>
        {prepared && hub.mode === "staging" ? " · Conexión de prueba" : ""}
      </small>
    </div>
  )
  const refreshButton = (
    <button className={s.refresh} aria-label="Actualizar" title="Actualizar" disabled={loading || busy} onClick={reload}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M3 10a9 9 0 0 1 16-4l2 3m0-6v6h-6M21 14a9 9 0 0 1-16 4l-2-3m0 6v-6h6" />
      </svg>
    </button>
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
  async function mapping(payload) {
    if (busy || !canManage || !detail || unverified) return
    work(true)
    warn("")
    try {
      const result = await send("mapping", propertyId, { ...payload, code: detail.item.code, id: detail.channel?.id })
      if (result.saved) {
        reset()
        go(0)
        tell("Conexión guardada sin activar. Planes vinculados: " + result.mapped + ". Revisá los cupos antes de abrir ventas.")
        await reload()
      }
      return result
    } catch (e) {
      warn(e.message)
    } finally {
      work(false)
    }
  }
  async function connect(item, prepareOnly = false) {
    if (item?.code === "DDC") return open(item)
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
  return (
    <div className={s.root}>
      <div className={s.top}>
        <h2>Distribución</h2>
        <nav aria-label="Distribución">
          {tabs.map((name, i) => (
            <button key={name} aria-current={tab === i ? "page" : undefined} onClick={() => change(i)}>
              {name}
            </button>
          ))}
        </nav>
      </div>
      {!detail && !frame && alert}
      {note && <p role="status">{note}</p>}
      {loading && !state ? (
        <p>Cargando distribución…</p>
      ) : !state ? (
        <button onClick={reload}>Reintentar</button>
      ) : (
        <>
          {tab === 0 && issue && (
            <div className={s.alert}>
              ⚠ Revisá los errores de conexión del alojamiento.<button onClick={() => change(5)}>Ver todos los errores</button>
            </div>
          )}
          <div className={s.paper}>
            {tab !== 2 && (
              <div className={s.line}>
                {header}
                <div className={s.row}>
                  {refreshButton}
                  {tab === 0 && canManage && discover}
                </div>
              </div>
            )}
            {tab === 0 &&
              (!canManage ? (
                <p>La administración de conexiones requiere permisos de gestión.</p>
              ) : unverified ? (
                <p>No se pudo verificar el estado de los canales.</p>
              ) : !list.length ? (
                <div className={s.empty}>
                  <div className={s.logos}>
                    {items.slice(0, 3).map((c) => (
                      <Mark item={c} key={c.code} />
                    ))}
                  </div>
                  <h3>Todavía no hay canales conectados</h3>
                  <p>Elegí dónde querés vender las habitaciones de {property?.name || "tu alojamiento"}.</p>
                  <button className={s.gold} onClick={() => change(1)}>
                    Descubrir canales
                  </button>
                </div>
              ) : (
                <Connections list={list} open={open} run={run} connect={connect} busy={busy || loading} />
              ))}
            {tab === 1 && <Directory items={items} list={list} open={open} verified={canManage && !unverified} />}
            {tab === 3 && (
              <section className={s.box}>
                <h3>Inventario para distribución</h3>
                {rooms.map((r) => (
                  <div className={s.line} key={r.id}>
                    <b>{r.name}</b>
                    <span>
                      {r.count} {r.count === 1 ? "unidad" : "unidades"}
                    </span>
                    <span>{r.external_id && r.rate ? "Categoría y tarifa vinculadas" : "Pendiente de mapeo"}</span>
                  </div>
                ))}
                {!ready && <p>Configurá categorías con unidades habilitadas para venta online.</p>}
              </section>
            )}
            {[2, 3].includes(tab) && (
              <DistributionRules
                key={tab}
                header={header}
                refreshButton={refreshButton}
                inventory={tab === 3}
                channels={list}
                rooms={rooms}
                rules={rules}
                unavailable={rulesUnavailable || unverified}
                run={run}
                busy={busy}
                discover={() => change(list.length ? 0 : 1)}
                canManage={canManage}
              />
            )}
            {tab === 4 && (
              <section className={s.box}>
                <div className={s.sub}>
                  <button aria-pressed={!conversion} onClick={() => convert(false)}>
                    Moneda de distribución
                  </button>
                  <button aria-pressed={conversion} onClick={() => convert(true)}>
                    Conversión personalizada
                  </button>
                </div>
                {conversion ? (
                  <>
                    <p>Simulá un cambio manual. El cálculo no modifica las tarifas del canal.</p>
                    <div className={s.row}>
                      <label>
                        Importe en {currency} <input type="number" min="0" value={amount} onChange={(e) => price(e.target.value)} />
                      </label>
                      <label>
                        Unidades de destino por {currency}{" "}
                        <input type="number" min="0" value={factor} onChange={(e) => rate(e.target.value)} />
                      </label>
                      <output>
                        {amount && amount >= 0 && factor > 0 && Number.isFinite(amount * factor)
                          ? (amount * factor).toLocaleString("es-AR", { maximumFractionDigits: 2 })
                          : "—"}
                      </output>
                    </div>
                  </>
                ) : (
                  <>
                    <p className={s.info}>ⓘ Verificá que la moneda elegida en cada canal coincida con la extranet.</p>
                    <b>Moneda del alojamiento · {currency}</b>
                    {list.map((c) => (
                      <div className={s.line} key={c.id}>
                        <b>{c.name}</b>
                        <span>{c.currency || "Sin informar"}</span>
                        <button onClick={() => connect(brand(c.code))}>Administrar</button>
                      </div>
                    ))}
                    {!list.length && <button onClick={() => change(0)}>Ir a Canales</button>}
                  </>
                )}
              </section>
            )}
            {tab === 5 && (
              <>
                <section className={s.box}>
                  <div className={s.info}>
                    <b>
                      <span className={s.switcher} data-on={active && !issue} /> Distribución activa en canales
                    </b>
                    <p>{status} · El estado se actualiza según las conexiones del alojamiento.</p>
                  </div>
                  <h3>Configuración general</h3>
                  <p>
                    {prepared ? "Alojamiento vinculado" : "Pendiente de preparación"} ·{" "}
                    {rooms.filter((r) => r.rate && r.external_id).length} de {rooms.length} categorías con tarifa vinculada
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
                      {process.env.NEXT_PUBLIC_VERCEL_ENV === "preview" && prepared && hub.mode === "staging" && hub.status === "staging" && (
                        <SandboxStatus key={hub.id} hub={hub} propertyId={propertyId} send={send} />
                      )}
                    </div>
                  )}
                </section>
              </>
            )}
            {tab === 5 && (
              <ChannelHealthPanel
                key={revision}
                propertyId={propertyId}
                prepared={prepared}
                canManage={canManage}
                onOpenManager={() => connect(null)}
              />
            )}
          </div>
        </>
      )}
      {(frame || detail) && (
        <Dialog
          wide={!!frame}
          detail={detail}
          title={detail?.item.name || "Administrar canales"}
          close={() => {
            if (!busy) {
              const sync = !!frame
              reset()
              if (sync || state?.deferOtherChannels) reload()
            }
          }}
        >
          {!detail && alert}
          {detail?.item.code === "DDC" ? (
            <DespegarSetup propertyId={propertyId} canManage={canManage} send={send} />
          ) : detail ? (
            <ChannelSetup
              {...detail}
              mapping={mapping}
              problem={error}
              frame={frame}
              rooms={rooms}
              currency={currency}
              close={reset}
              canManage={canManage && !unverified}
              prepared={prepared}
              busy={busy || loading}
              connect={connect}
            />
          ) : (
            <iframe title="Gestión del canal" src={frame} referrerPolicy="no-referrer" />
          )}
        </Dialog>
      )}
    </div>
  )
}
