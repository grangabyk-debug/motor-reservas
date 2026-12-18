"use client"
import {useEffect,useMemo,useState} from "react"
import useDashboardData from "./useDashboardData"
import DashboardOperationsPulse from "./DashboardOperationsPulse"
import HealthCenterPanel from "../operations/HealthCenterPanel"
import s from "./dashboard.module.css"
import ReceptionDesk from "./ReceptionDesk"
import useReservationTags from "../reservations/useReservationTags"
import PlanningReservationSheet from "../planning/PlanningReservationSheet"
import DashboardForecast from "./DashboardForecast"
import v from "./dashboardViz.module.css"
import DashboardHotelPhoto from "./DashboardHotelPhoto"
import ReceptionCounters from "./ReceptionCounters"
import styles from "./dashboardDay.module.css"

export default function DashboardWorkspace({ propertyId, property, onNavigate, allowedViews = [], active = true }) {
  const [opsDay, setOpsDay] = useState(0),[deskView,setDeskView]=useState("arrivals")
  const [deskReservation,setDeskReservation]=useState(null),[forecastOffset,setForecastOffset]=useState(0)
  const data = useDashboardData(propertyId, allowedViews.includes("maintenance"),allowedViews.includes("planning"),opsDay,allowedViews.includes("reservations"),forecastOffset)
  const tagging=useReservationTags(propertyId,allowedViews.includes("reservations"))
  const identity = <div className={styles.identity}><DashboardHotelPhoto propertyId={propertyId} name={property?.name}/><h2>Panel principal</h2>{property?.name&&<span>{property.name}</span>}</div>
  useEffect(()=>{setDeskReservation(null);setOpsDay(0);setForecastOffset(0)},[propertyId])
  const [opsQuery, setOpsQuery] = useState("")
  const [pendingOnly,setPendingOnly] = useState(false)
  const can = id => allowedViews.includes(id)
  const ops = useMemo(()=>Object.fromEntries(Object.entries(data.deskOps).map(([key,value])=>[key,Array.isArray(value)?value.map(item=>({...item,reservationTags:tagging.permissions.view?tagging.byReservation.get(String(item.id))||[]:[]})):value])),[data.deskOps,tagging.permissions.view,tagging.byReservation])
  const openReservation = (item,section="overview",action=null) => setDeskReservation({propertyId,item,section,action})
  const bookingInsights = data.bookingInsights || { days: [], channels: [], total: 0, today: 0, previousSix: 0 }
  const paceMax = Math.max(1, ...bookingInsights.days.map((day) => Number(day.value) || 0))
  const previousAverage = bookingInsights.previousSix ? bookingInsights.previousSix / 6 : 0
  const priorities = <DashboardOperationsPulse key={propertyId} propertyId={propertyId} data={data} onNavigate={onNavigate} onOpenReservation={openReservation} allowedViews={allowedViews} active={active} canManageRates={["owner","manager","revenue"].includes(property?.role)}/>
  const counters = can("dailycontrol")&&<ReceptionCounters propertyId={propertyId} active={active} onNavigate={onNavigate}/>
  return (
    <section className={`${s.page} ${styles.page}`} data-dashboard-layout="reception-v2">
      {data.error&&<div role="alert" className={s.notice}>{data.error}</div>}
      {can("reservations")&&<ReceptionDesk identity={identity} sidePanel={priorities} counters={counters} data={data} ops={ops} opsDay={opsDay} setOpsDay={setOpsDay} opsQuery={opsQuery} setOpsQuery={setOpsQuery} pendingOnly={pendingOnly} setPendingOnly={setPendingOnly} deskView={deskView} setDeskView={setDeskView} onOpenReservation={openReservation} propertyName={property?.name} canPrint={can("reports")||can("receptionreports")} canPayment={can("dailycash")}/>}
      {!can("reservations")&&<>
        <div className={styles.fallback}>{identity}{counters}<button type="button" onClick={data.load} disabled={data.refreshing}>{data.refreshing?"Actualizando…":"Actualizar"}</button></div>
        {priorities}
      </>}
      {can("channelmanager")&&<HealthCenterPanel propertyId={propertyId} onNavigate={onNavigate} allowedViews={allowedViews}/>}
      {deskReservation?.propertyId===propertyId&&can("reservations")&&<PlanningReservationSheet key={deskReservation.item.id} context="reception" initialSection={deskReservation.section} initialAction={deskReservation.action} item={deskReservation.item} propertyId={propertyId} allowedViews={allowedViews} onClose={()=>{setDeskReservation(null);data.load()}} onNavigate={(target,options)=>{setDeskReservation(null);onNavigate?.(target,options)}} onOpenFull={()=>{setDeskReservation(null);onNavigate?.("reservations",{reservationId:deskReservation.item.id})}}/>}
      {can("planning")&&<DashboardForecast data={data} offset={forecastOffset} onOffset={setForecastOffset} canFinance={can("reports")} onPlanning={()=>onNavigate?.("planning")}/>}
      {can("reservations")&&data.hasData&&<details className={styles.trends}>
        <summary>Reservas de los últimos 7 días <span>{bookingInsights.total} nuevas · Ritmo y canales</span></summary>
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
      </details>}
    </section>
  )
}
