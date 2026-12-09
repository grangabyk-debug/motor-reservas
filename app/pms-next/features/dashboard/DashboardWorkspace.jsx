"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { OLIVIA_SIZE, OLIVIA_PALETTE_B64, OLIVIA_INDEX_B64 } from "../../components/oliviaAvatarData"
import OliviaAssistant from "../../components/OliviaAssistant"
import useDashboardData from "./useDashboardData"
import DashboardOperationsPulse from "./DashboardOperationsPulse"
import s from "./dashboard.module.css"
import d from "./frontDesk.module.css"
import v from "./dashboardViz.module.css"
import u from "./dashboardUnified.module.css"
import {deskRows,deskStatus,isStaying,occupiedCount} from "./receptionView.mjs"

const shortcuts = [
  { id: "planning", label: "Planning", icon: "▦" },
  { id: "quotes", label: "Presupuestar", icon: "◇" },
  { id: "messages", label: "Mensajes", icon: "◌" },
  { id: "finance", label: "Finanzas", icon: "▤" },
  { id: "rates", label: "Tarifas y disponibilidad", icon: "↗" },
]

const DEFAULT_WIDGETS = ["occupancy", "arrivals", "departures", "inhouse", "ready", "collected"]
const money = (value, currency = "ARS") =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: currency || "ARS",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0)

const initials = (value) =>
  String(value || "H")
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()

const actualVip = (value) => {
  const normalized = String(value || "").trim()
  return normalized && !["standard", "normal", "none", "sin vip", "default"].includes(normalized.toLowerCase())
    ? normalized
    : ""
}

function MetricIcon({ type }) {
  const common = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.9", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true }
  if (type === "occupancy") return <svg {...common}><path d="M3 17V9h18v8"/><path d="M5 9V6h6a3 3 0 0 1 3 3"/><path d="M3 17v3M21 17v3M3 14h18"/></svg>
  if (type === "arrivals") return <svg {...common}><circle cx="12" cy="12" r="9"/><path d="m8 12 2.6 2.7L16 9"/></svg>
  if (type === "departures") return <svg {...common}><path d="M10 17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/><path d="m14 8 4 4-4 4M18 12H9"/></svg>
  if (type === "inhouse") return <svg {...common}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 1-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
  if (type === "ready") return <svg {...common}><path d="m4 19 8-8"/><path d="m9 6 9 9"/><path d="M14 3 3 14l7 7L21 10z"/></svg>
  return <svg {...common}><circle cx="12" cy="12" r="9"/><path d="M16 8.5c-.8-.7-2-1.1-3.2-1.1-1.8 0-3 .8-3 2s1 1.8 3.2 2.3c2.1.5 3.2 1.2 3.2 2.5 0 1.4-1.4 2.4-3.4 2.4-1.4 0-2.8-.5-3.8-1.3M12.8 5.6v12.8"/></svg>
}

function GuestRow({ item, kind, offset, onOpen }) {
  const time = kind === "arrival" ? item.hora_llegada_estimada : kind === "departure" ? item.hora_salida_estimada : null
  const roomLabel = item.roomNames?.length ? item.roomNames.join(", ") : "Sin habitación"
  const status = deskStatus(item,kind,offset)
  const vip = actualVip(item.vipLevel)
  const tags = (item.guestTags || []).slice(0, 2)
  return (
    <button type="button" className={d.guestRow} data-alert={item.roomMaintenance||item.roomDirty&&kind==="arrival"?"room":item.balance>0?"balance":undefined} onClick={onOpen} title={item.guestProfileNotes || undefined}>
      <span className={d.guestAvatar}>{initials(item.nombre_huesped)}</span>
      <span className={d.guestMain}>
        <b>{item.nombre_huesped}</b>
        <small>{roomLabel} · {item.canal_reserva || "Directa"}{time ? ` · ${time}` : ""}</small>
        <span className={d.guestFlags}><em data-kind={status.tone==="done"?"ok":status.tone==="pending"?"warn":"info"}>{status.label}</em>
          {vip ? <em data-kind="vip">VIP {vip}</em> : null}
          {item.guestLanguage ? <em data-kind="info">{item.guestLanguage}</em> : null}
          {tags.map((tag) => <em data-kind="info" key={tag}>{tag}</em>)}
          {item.roomMaintenance ? <em data-kind="danger">Mantenimiento</em> : item.roomDirty && kind === "arrival" ? <em data-kind="warn">Habitación sucia</em> : null}
          {item.balance > 0 ? <em data-kind="money">Saldo {money(item.balance, item.moneda)}</em> : <em data-kind="ok">Pago cubierto</em>}
        </span>
      </span>
      <span className={d.guestPax}>{item.cantidad_huespedes || 1} pax <small aria-hidden="true">›</small></span>
    </button>
  )
}

function ReservationPreview({ item, onOpen }) {
  const state = String(item.estado || "reservada").toLowerCase()
  const label = state === "checkin" || state === "alojado" || state === "en_casa" ? "En estadía" : state === "confirmada" ? "Confirmada" : "Próxima"
  return (
    <button type="button" className={s.reservationPreview} onClick={onOpen}>
      <span className={s.reservationAvatar}>{initials(item.nombre_huesped)}</span>
      <span className={s.reservationCopy}>
        <strong>{item.nombre_huesped || "Huésped"}</strong>
        <small>{item.fecha_entrada} → {item.fecha_salida} · {item.roomNames?.[0] || "Sin habitación"}</small>
      </span>
      <span className={s.reservationStatus} data-state={state}>{label}</span>
    </button>
  )
}

function DashboardWelcomeAvatar() {
  const canvas = useRef(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    try {
      const ctx = canvas.current?.getContext("2d")
      if (!ctx) return
      const palette = Uint8Array.from(atob(OLIVIA_PALETTE_B64), c => c.charCodeAt(0))
      const indexes = Uint8Array.from(atob(OLIVIA_INDEX_B64), c => c.charCodeAt(0))
      if (indexes.length !== OLIVIA_SIZE * OLIVIA_SIZE) return
      const pixels = new Uint8ClampedArray(indexes.length * 4)
      for (let i = 0; i < indexes.length; i++) {
        const offset = indexes[i] * 4
        pixels.set(palette.subarray(offset, offset + 4), i * 4)
      }
      ctx.putImageData(new ImageData(pixels, OLIVIA_SIZE, OLIVIA_SIZE), 0, 0)
      setReady(true)
    } catch {
      setReady(false)
    }
  }, [])
  return <span className="hl-dash-greeting-avatar" role="img" aria-label="OlivIA">
    {!ready && <span aria-hidden="true">HL</span>}
    <canvas ref={canvas} width={OLIVIA_SIZE} height={OLIVIA_SIZE} aria-hidden="true" style={{visibility: ready ? "visible" : "hidden"}}/>
  </span>
}

export default function DashboardWorkspace({ propertyId, property, onNavigate, allowedViews = [] }) {
  const data = useDashboardData(propertyId)
  const m = data.metrics
  const [opsDay, setOpsDay] = useState(0)
  const [opsQuery, setOpsQuery] = useState("")
  const [pendingOnly,setPendingOnly] = useState(false)
  const [widgetOrder, setWidgetOrder] = useState(DEFAULT_WIDGETS)
  const [dragging, setDragging] = useState("")
  const [oliviaHidden, setOliviaHidden] = useState(false)
  const [welcomeVisible, setWelcomeVisible] = useState(true)
  const allowed = useMemo(() => new Set(allowedViews), [allowedViews])
  const can = (id) => allowed.has(id)


  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`hl:dashboard-widgets:${propertyId}`) || "null")
      if (Array.isArray(saved) && saved.length) {
        setWidgetOrder([
          ...saved.filter((id) => DEFAULT_WIDGETS.includes(id)),
          ...DEFAULT_WIDGETS.filter((id) => !saved.includes(id)),
        ])
      }
    } catch {}
  }, [propertyId])

  useEffect(() => {
    try {
      setOliviaHidden(localStorage.getItem(`hl:olivia-hidden:${propertyId}`) === "1")
    } catch {
      setOliviaHidden(false)
    }
  }, [propertyId])

  function saveOrder(next) {
    setWidgetOrder(next)
    try {
      localStorage.setItem(`hl:dashboard-widgets:${propertyId}`, JSON.stringify(next))
    } catch {}
  }

  function dropOn(target) {
    if (!dragging || dragging === target) return
    const next = widgetOrder.filter((id) => id !== dragging)
    const index = next.indexOf(target)
    next.splice(index, 0, dragging)
    saveOrder(next)
    setDragging("")
  }

  function setOliviaVisibility(hidden) {
    setOliviaHidden(hidden)
    try {
      if (hidden) localStorage.setItem(`hl:olivia-hidden:${propertyId}`, "1")
      else localStorage.removeItem(`hl:olivia-hidden:${propertyId}`)
    } catch {}
  }

  const quickLinks = shortcuts.filter((item) => can(item.id))
  const ops = data.operationsByOffset?.[opsDay] || { arrivals: [], inhouse: [], departures: [] }
  const assistantContext = useMemo(() => {
    const current = data.operationsByOffset?.[0] || { arrivals: [], inhouse: [], departures: [] }
    const unique = new Map()
    ;[...(current.arrivals || []), ...(current.inhouse || []), ...(current.departures || [])].forEach((item) => unique.set(item.id, item))
    return {
      plataforma: "HabitaciónLlena.com · PMS hotelero",
      hoy: new Date().toLocaleDateString("en-CA"),
      alojamientos: propertyId ? [{ id: propertyId, nombre: property?.name || "Alojamiento actual" }] : [],
      metricas: {
        llegadasHoy: m.arrivals,
        salidasHoy: m.departures,
        alojados: m.inhouse,
        ocupacion: Number(m.occupancy || 0),
        habitacionesActivas: m.totalRooms,
        habitacionesSucias: m.dirty,
        habitacionesListas: m.ready,
        mantenimiento: m.maintenance,
        mantenimientoUrgente: m.urgent,
        checklistCompletado: m.checkPct,
        cobradoHoy: m.collectedByCurrency?.length>1?null:m.collected,
        cobradoPorMoneda: m.collectedByCurrency,
      },
      reservas: [...unique.values()].slice(0, 80).map((item) => ({
        id: item.id,
        numero: item.numero_reserva || null,
        nombre: item.nombre_huesped || "Huésped",
        entrada: item.fecha_entrada,
        salida: item.fecha_salida,
        estado: item.estado,
        habitaciones: item.roomNames || [],
        canal: item.canal_reserva || "Directa",
        huespedes: item.cantidad_huespedes || 1,
        saldo: Number(item.balance || 0),
        moneda: item.moneda || "ARS",
        vip: actualVip(item.vipLevel) || null,
        alertaHabitacion: item.roomMaintenance ? "mantenimiento" : item.roomDirty ? "sucia" : null,
      })),
    }
  }, [data.operationsByOffset, m, propertyId, property?.name])

  const filterRows = (rows) => {
    const term = opsQuery.trim().toLowerCase()
    return term
      ? rows.filter((item) => `${item.nombre_huesped} ${item.numero_reserva || ""} ${(item.roomNames || []).join(" ")} ${item.canal_reserva || ""} ${actualVip(item.vipLevel)} ${(item.guestTags || []).join(" ")}`.toLowerCase().includes(term))
      : rows
  }

  const columns = [
    { key: "arrivals", title: "Llegadas", kind: "arrival" },
    { key: "inhouse", title: opsDay===0?"En casa":"Estadías previstas", kind: "inhouse" },
    { key: "departures", title: "Salidas", kind: "departure" },
  ]
  const openReservation = (item) => onNavigate?.("reservations", { reservationId: item.id })

  const widgets = {
    occupancy: { label: "Ocupación prevista", value: `${m.occupancy.toFixed(0)}%`, note: `${m.inhouse} / ${m.totalRooms} hab. reservadas`, view: "planning", tone: "violet", icon: "occupancy" },
    arrivals: { label: "Llegadas hoy", value: m.arrivals, note: "check-in programados", view: "reservations", tone: "green", icon: "arrivals" },
    departures: { label: "Salidas hoy", value: m.departures, note: "check-out programados", view: "reservations", tone: "rose", icon: "departures" },
    inhouse: { label: "En casa", value: (data.operationsByOffset?.[0]?.inhouse||[]).filter(isStaying).length, note: "estadías con ingreso", view: "reservations", tone: "blue", icon: "inhouse" },
    ready: { label: "Habitaciones listas", value: m.ready, note: `${m.dirty} requieren limpieza`, view: "housekeeping", tone: "cyan", icon: "ready" },
    collected: { label: "Cobros del día", value: (m.collectedByCurrency||[]).length>1?"Varias monedas":money(m.collectedByCurrency?.[0]?.amount??m.collected,m.collectedByCurrency?.[0]?.currency||"ARS"), note: (m.collectedByCurrency||[]).length>1?m.collectedByCurrency.map(p=>p.currency+" "+Number(p.amount).toLocaleString("es-AR")).join(" · "):"pagos registrados hoy", view: "finance", tone: "emerald", icon: "collected" },
  }

  const visibleWidgets = widgetOrder.filter((id) => widgets[id] && can(widgets[id].view))
  const occupancyBars = [-1, 0, 1].map((offset) => {
    const item = data.operationsByOffset?.[offset] || { inhouse: [] }
    const labels = { [-1]: "Ayer", [0]: "Hoy", [1]: "Mañana" }
    const rooms = occupiedCount(item.inhouse || [])
    return {
      offset,
      label: labels[offset],
      rooms,
      pct: m.totalRooms ? Math.min(100, Math.round((rooms / m.totalRooms) * 100)) : 0,
      today: offset === 0,
    }
  })
  const bookingInsights = data.bookingInsights || { days: [], channels: [], total: 0, today: 0, previousSix: 0 }
  const paceMax = Math.max(1, ...bookingInsights.days.map((day) => Number(day.value) || 0))
  const previousAverage = bookingInsights.previousSix ? bookingInsights.previousSix / 6 : 0
  const reservationPreviewRows = (() => {
    const unique = new Map()
    for (const offset of [0, 1]) {
      const item = data.operationsByOffset?.[offset] || { arrivals: [], inhouse: [], departures: [] }
      ;[...(item.arrivals || []), ...(item.inhouse || []), ...(item.departures || [])].forEach((row) => unique.set(row.id, row))
    }
    return [...unique.values()].slice(0, 4)
  })()

  return (
    <section className={s.page} data-dashboard-layout="reception-v2">
      <style>{`
        [data-workspace="dashboard"] .hl-dash-greeting-row{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:12px}
        [data-workspace="dashboard"] .hl-dash-greeting-row>[class*="compactTools"]{margin:0 0 0 auto;flex:0 1 auto;justify-content:flex-end}
        [data-workspace="dashboard"] .hl-dash-greeting{display:flex;align-items:center;gap:12px;flex:1 1 370px;min-width:0;padding:10px 12px;border:1px solid color-mix(in srgb,var(--accent) 21%,var(--line));border-radius:14px;background:linear-gradient(105deg,var(--panelSolid),color-mix(in srgb,var(--accent) 4%,var(--panelSolid)));box-shadow:0 3px 12px #19283d08}
        [data-workspace="dashboard"] .hl-dash-greeting-avatar{position:relative;display:grid;place-items:center;width:48px;height:48px;flex:0 0 48px;border-radius:50%;overflow:hidden;background:#e5dff8;border:2px solid var(--panelSolid);box-shadow:0 0 0 1px color-mix(in srgb,var(--accent) 35%,var(--line));color:#5442b5;font-weight:850}
        [data-workspace="dashboard"] .hl-dash-greeting-avatar canvas{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:cover}
        [data-workspace="dashboard"] .hl-dash-greeting-copy{min-width:0;flex:1;display:grid;gap:3px;border-left:1px solid var(--line);padding-left:12px}
        [data-workspace="dashboard"] .hl-dash-greeting-copy b{font-size:14px;line-height:1.3;color:var(--text)}
        [data-workspace="dashboard"] .hl-dash-greeting-detail{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;color:var(--muted);font-size:12px;line-height:1.35;overflow-wrap:anywhere}
        [data-workspace="dashboard"] .hl-dash-greeting-state{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;border-radius:999px;padding:2px 7px;background:color-mix(in srgb,#21824e 11%,var(--panelSolid));color:#176b42;font-size:10px;font-weight:750}
        [data-workspace="dashboard"] .hl-dash-greeting-state:before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
        [data-workspace="dashboard"] .hl-dash-greeting-state[data-state="loading"],[data-workspace="dashboard"] .hl-dash-greeting-state[data-state="error"]{color:var(--muted);background:color-mix(in srgb,var(--muted) 9%,var(--panelSolid))}
        [data-theme="dark"] [data-workspace="dashboard"] .hl-dash-greeting-state[data-state="live"]{color:#80dab0}
        [data-workspace="dashboard"] .hl-dash-greeting-close{flex:0 0 28px;display:grid;place-items:center;width:28px;height:28px;border:0;background:transparent;color:var(--muted);border-radius:7px;cursor:pointer;font-size:20px!important;line-height:1}
        [data-workspace="dashboard"] .hl-dash-greeting-close:hover{background:color-mix(in srgb,var(--accent) 9%,var(--panelSolid));color:var(--text)}
        @media(max-width:480px){[data-workspace="dashboard"] .hl-dash-greeting{gap:8px;padding:9px;flex-basis:100%}[data-workspace="dashboard"] .hl-dash-greeting-avatar{width:40px;height:40px;flex-basis:40px}[data-workspace="dashboard"] .hl-dash-greeting-copy{padding-left:8px}[data-workspace="dashboard"] .hl-dash-greeting-row>[class*="compactTools"]{margin-left:0;justify-content:flex-start}}
      `}</style>
      <div className="hl-dash-greeting-row">
        {welcomeVisible ? <div className="hl-dash-greeting">
          <DashboardWelcomeAvatar/>
          <div className="hl-dash-greeting-copy">
            <b>Bienvenido. Así está tu hotel hoy.</b>
            <div className="hl-dash-greeting-detail">
              <span>{property?.name || "Tu alojamiento"} · Resumen operativo</span>
              <span className="hl-dash-greeting-state" data-state={data.error ? "error" : data.loading ? "loading" : "live"} role="status">{data.error ? "Sin actualizar" : data.loading ? "Actualizando" : "En vivo"}</span>
            </div>
          </div>
          <button type="button" className="hl-dash-greeting-close" onClick={() => setWelcomeVisible(false)} aria-label="Cerrar bienvenida">×</button>
        </div> : null}
        <div className={u.compactTools}>
          <button type="button" onClick={() => saveOrder(DEFAULT_WIDGETS)}>Restablecer orden</button>
          <button type="button" data-live="true" onClick={data.load} disabled={data.loading}>{data.loading ? "Actualizando…" : "Actualizar"}</button>
        </div>
      </div>

      {data.error ? <div className={s.notice}>{data.error}</div> : null}

      <div className={s.metricGrid}>
        {visibleWidgets.map((id) => {
          const widget = widgets[id]
          return (
            <button
              key={id}
              type="button"
              draggable
              onDragStart={() => setDragging(id)}
              onDragEnd={() => setDragging("")}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => dropOn(id)}
              data-tone={widget.tone}
              className={`${s.metricCard} ${dragging === id ? s.dragging : ""}`}
              onClick={() => {if(["arrivals","departures","inhouse"].includes(id)){setOpsDay(0);setOpsQuery("");setPendingOnly(false);document.getElementById("hl-desk-"+id)?.scrollIntoView({block:"nearest"});document.getElementById("hl-desk-"+id)?.focus({preventScroll:true})}else onNavigate?.(widget.view)}}
            >
              <span className={s.metricIcon}><MetricIcon type={widget.icon}/></span>
              <span className={s.metricBody}>
                <small>{widget.label}</small>
                <strong className={id === "collected" ? s.moneyValue : ""}>{data.loading||data.error?"—":widget.value}</strong>
                <em>{widget.note}</em>
              </span>
              <i className={s.dragHandle}>⋮⋮</i>
            </button>
          )
        })}
      </div>

      <div className={s.insightGrid}>
        {can("planning")&&<article className={s.panelCard+" "+s.occupancyCard}>
          <header className={s.panelHeader}><div><strong>Ocupación prevista</strong><small>Habitaciones reservadas · ayer, hoy y mañana</small></div><button type="button" onClick={()=>onNavigate?.("planning")}>Ver planning ›</button></header>
          {data.loading||data.error?<div className={s.emptyPanel}>{data.error?"No se pudo actualizar":"Cargando ocupación…"}</div>:<div className={s.trendChart}>
            <div className={s.trendScale}><span>100%</span><span>50%</span><span>0%</span></div><div className={s.trendPlot}><svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H300 M0 50H300 M0 100H300" fill="none" stroke="var(--line)" vectorEffect="non-scaling-stroke"/><polygon points={"25,100 "+occupancyBars.map((item,i)=>String(25+i*125)+","+String(100-item.pct)).join(" ")+" 275,100"} fill="color-mix(in srgb,var(--accent) 13%,transparent)"/><polyline points={occupancyBars.map((item,i)=>String(25+i*125)+","+String(100-item.pct)).join(" ")} fill="none" stroke="var(--accent)" strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>{occupancyBars.map((item,i)=><circle key={item.offset} cx={25+i*125} cy={100-item.pct} r="3" fill="var(--accent)"/>)}</svg><div className={s.trendLabels}>{occupancyBars.map(item=><div key={item.offset} data-today={item.today?"1":"0"}><b>{item.pct}%</b><small>{item.label} · {item.rooms} hab.</small></div>)}</div></div>
          </div>}
        </article>}
        <DashboardOperationsPulse propertyId={propertyId} data={data} onNavigate={onNavigate} allowedViews={allowedViews}/>
      </div>

      {can("reservations") ? (
        <section className={d.frontDesk+" "+s.frontDeskWrap} aria-label="Recepción diaria">
          <header className={d.frontDeskHead}>
            <div><h2>Recepción diaria</h2><p>{ops.day?new Intl.DateTimeFormat("es-AR",{weekday:"long",day:"numeric",month:"long"}).format(new Date(ops.day+"T12:00:00")):"Movimiento del alojamiento"}</p></div>
            <div className={d.frontDeskTools}>
              <div className={d.dayTabs} aria-label="Fecha de recepción">{[[-1,"Ayer"],[0,"Hoy"],[1,"Mañana"]].map(([value,label])=><button type="button" key={value} aria-pressed={opsDay===value} className={opsDay===value?d.dayActive:""} onClick={()=>{setOpsDay(value);setPendingOnly(false)}}>{label}</button>)}</div>
              <button type="button" className={d.pendingFilter} aria-pressed={pendingOnly} disabled={opsDay<0} onClick={()=>setPendingOnly(p=>!p)}>Pendientes</button>
              <label className={d.deskSearch}><span aria-hidden="true">⌕</span><input aria-label="Buscar en recepción" value={opsQuery} onChange={e=>setOpsQuery(e.target.value)} placeholder="Huésped, habitación o reserva"/>{opsQuery&&<button type="button" aria-label="Limpiar búsqueda" onClick={()=>setOpsQuery("")}>×</button>}</label>
            </div>
          </header>
          <div className={d.frontDeskGrid}>{columns.map(column=>{
            const all=deskRows(ops,column.key,opsDay),rows=deskRows(ops,column.key,opsDay,opsQuery,pendingOnly);
            return <article tabIndex={-1} id={"hl-desk-"+column.key} data-desk-column={column.key} data-kind={column.kind} className={d.deskColumn} key={column.key}>
              <header><div><b>{column.title}</b><small>{column.kind==="arrival"?"Check-in":column.kind==="departure"?"Check-out":opsDay===0?"Ingresos registrados":"Según reservas"}</small></div><span>{rows.length}{rows.length!==all.length?" / "+all.length:""}</span></header>
              <div className={d.guestList}>{data.error?<div className={d.emptyOps}>No se pudieron actualizar los datos.</div>:data.loading?<div className={d.emptyOps}>Cargando recepción…</div>:rows.length?rows.map(item=><GuestRow key={column.key+"-"+item.id} item={item} kind={column.kind} offset={opsDay} onOpen={()=>openReservation(item)}/>):<div className={d.emptyOps}>{opsQuery||pendingOnly?"Sin coincidencias":"Sin movimientos"}<small>{opsQuery||pendingOnly?"Probá cambiar los filtros.":column.kind==="arrival"?"No hay llegadas para este día.":column.kind==="departure"?"No hay salidas para este día.":"No hay estadías para esta vista."}</small></div>}</div>
            </article>
          })}</div>
        </section>
      ) : null}

      {can("reservations") ? (
        <section className={v.vizGrid} aria-label="Rendimiento comercial reciente">
          <article className={v.vizCard}>
            <header className={v.vizHeader}>
              <div className={v.vizTitle}>
                <strong>Ritmo de reservas</strong>
                <small>Nuevas reservas creadas · últimos 7 días</small>
              </div>
              <span className={v.vizMeta}>{bookingInsights.total} en 7 días</span>
            </header>
            {bookingInsights.total ? (
              <div className={v.paceChart} role="img" aria-label={`Reservas creadas en los últimos siete días. Hoy: ${bookingInsights.today}.`}>
                {bookingInsights.days.map((day, index) => (
                  <div className={v.paceDay} data-today={index === bookingInsights.days.length - 1 ? "1" : "0"} key={day.key}>
                    <span className={v.paceValue}>{day.value}</span>
                    <div className={v.paceTrack}><i style={{ height: `${(day.value / paceMax) * 100}%` }}/></div>
                    <b>{day.label}</b>
                  </div>
                ))}
              </div>
            ) : <div className={v.emptyViz}>Todavía no hay reservas nuevas registradas en los últimos 7 días.</div>}
            <div className={v.dataNote}>
              Hoy ingresaron {bookingInsights.today} reservas nuevas. Promedio de los 6 días anteriores: {previousAverage.toLocaleString("es-AR", { maximumFractionDigits: 1 })} por día.
            </div>
          </article>

          <article className={v.vizCard}>
            <header className={v.vizHeader}>
              <div className={v.vizTitle}>
                <strong>Canales de venta</strong>
                <small>Origen de las reservas nuevas · 7 días</small>
              </div>
            </header>
            {bookingInsights.channels.length ? (
              <div className={v.channelList}>
                {bookingInsights.channels.map((channel) => (
                  <div className={v.channelRow} key={channel.label}>
                    <span className={v.channelLabel}>{channel.label}</span>
                    <span className={v.channelValue}>{channel.value} · {channel.pct}%</span>
                    <div className={v.channelTrack}><i style={{ width: `${Math.max(2, channel.pct)}%` }}/></div>
                  </div>
                ))}
              </div>
            ) : <div className={v.emptyViz}>Sin actividad suficiente para comparar canales.</div>}
            <div className={v.dataNote}>Se cuentan reservas creadas realmente en el PMS; canceladas y no-show quedan fuera.</div>
          </article>
        </section>
      ) : null}

      {quickLinks.length > 0 ? (
        <section className={s.quickSection}>
          <header><strong>Accesos rápidos</strong><small>Atajos frecuentes del PMS</small></header>
          <div className={s.quickGrid}>{quickLinks.map((item) => <button key={item.id} className={s.quickLink} type="button" onClick={() => onNavigate?.(item.id)}><span>{item.icon}</span>{item.label}</button>)}</div>
        </section>
      ) : null}

    </section>
  )
}
