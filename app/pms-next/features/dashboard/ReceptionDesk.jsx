"use client"
import d from "./frontDesk.module.css"
import s from "./dashboard.module.css"
import {deskRows,deskStatus} from "./receptionView.mjs"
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


export default function ReceptionDesk({data,ops,opsDay,setOpsDay,opsQuery,setOpsQuery,pendingOnly,setPendingOnly,onOpenReservation}){const columns=[{key:"arrivals",title:"Llegadas",kind:"arrival"},{key:"inhouse",title:opsDay===0?"En casa":"Estadías previstas",kind:"inhouse"},{key:"departures",title:"Salidas",kind:"departure"}];return (<section className={d.frontDesk+" "+s.frontDeskWrap} aria-label="Recepción diaria">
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
              <div className={d.guestList}>{data.error&&!data.hasData?<div className={d.emptyOps}>No se pudieron actualizar los datos.</div>:!data.hasData?<div className={d.emptyOps}>Cargando recepción…</div>:rows.length?rows.map(item=><GuestRow key={column.key+"-"+item.id} item={item} kind={column.kind} offset={opsDay} onOpen={()=>onOpenReservation(item)}/>):<div className={d.emptyOps}><span>{opsQuery||pendingOnly?"Sin coincidencias":"Sin movimientos"}</span><small>{opsQuery||pendingOnly?"Probá cambiar los filtros.":column.kind==="arrival"?"No hay llegadas para este día.":column.kind==="departure"?"No hay salidas para este día.":"No hay estadías para esta vista."}</small></div>}</div>
            </article>
          })}</div>
        </section>)}
