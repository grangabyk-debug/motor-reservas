"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { supabase } from "../../../../lib/supabase"
import usePmsAutoRefresh from "../../core/usePmsAutoRefresh"
import{allRateRows}from"../rates/rateWorkspaceData"
import{forecastDate}from"./dashboardForecastModel.mjs"
import{buildReceptionDay}from"./receptionDayModel.mjs"

const dateKey = (offset) => {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() + offset)
  return date.toLocaleDateString("en-CA")
}
const localDayStartISO = (offset) => {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  date.setHours(0, 0, 0, 0)
  return date.toISOString()
}
const localDateKey = (value) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-CA")
}
const validPayment = (payment) => !["void", "cancelado", "anulado", "cancelled"].includes(String(payment.estado || "").toLowerCase())
const validReservation = (reservation) => !reservation.no_show && !["cancelada", "cancelado", "cancelled"].includes(String(reservation.estado || "").toLowerCase())
const roomIds = (item) => [...new Set([item.habitacion_id, ...(item.habitaciones_ids || [])].filter(Boolean).map(Number))]

export default function useDashboardData(propertyId, maintenanceEnabled = false, forecastEnabled = false, deskOffset = 0, deskEnabled = true, forecastOffset = 0) {
  const empty = useMemo(() => ({ rooms: [], reservations: [], bookingActivity: [], maintenance: [], housekeeping: [], paymentsToday: [], reservationPayments: [], guestProfiles: [] }), [propertyId])
  const [snapshot, setSnapshot] = useState(null)
  const [refreshing, setRefreshing] = useState(true)
  const [error, setError] = useState("")
  const flight = useRef(null)
  const hasData = snapshot?.propertyId === propertyId
  const { rooms, reservations, bookingActivity, maintenance, housekeeping, paymentsToday, reservationPayments, guestProfiles } = hasData ? snapshot : empty
  const loading = !hasData && refreshing

  const load = useCallback(async () => {
    if (!propertyId) return
    if (flight.current?.propertyId === propertyId) { flight.current.pending = true; return }
    const request = { propertyId, pending: false }
    flight.current = request
    setRefreshing(true)
    const selectedDay=dateKey(deskOffset),selectedStart=localDayStartISO(deskOffset),selectedEnd=localDayStartISO(deskOffset+1)
    const yesterday = dateKey(-1)
    const today = dateKey(0)
    const tomorrow = dateKey(1)
    const dayAfter = dateKey(2)
    const pickupStart = localDayStartISO(-6)
    const pickupEnd = localDayStartISO(1)
    const forecastStart=forecastDate(today,forecastOffset),forecastEnd=forecastDate(forecastStart,14)
    try {
      const [roomRes, resRes, pickupRes, maintRes, hkRes, payTodayRes, forecastRes, deskRes] = await Promise.all([
        supabase.from("habitaciones").select("id,nombre,tipo,estado,activa").eq("property_id", propertyId).eq("activa", true),
        supabase.from("reservas").select("id,numero_reserva,nombre_huesped,habitacion_id,habitaciones_ids,fecha_entrada,fecha_salida,estado,no_show,precio_total,moneda,cantidad_huespedes,canal_reserva,hora_llegada_estimada,hora_salida_estimada,notas,guest_profile_id").eq("property_id", propertyId).lte("fecha_entrada", dayAfter).gte("fecha_salida", yesterday).neq("estado", "cancelada"),
        supabase.from("reservas").select("id,created_at,estado,no_show,canal_reserva").eq("property_id", propertyId).gte("created_at", pickupStart).lt("created_at", pickupEnd),
        maintenanceEnabled ? supabase.from("hotel_maintenance_tickets").select("id,priority,status").eq("property_id", propertyId).in("status", ["open","assigned","in_progress","waiting_parts","waiting_vendor"]) : Promise.resolve({data:[],error:null}),
        supabase.from("hotel_housekeeping_tasks").select("id,status,checklist,scheduled_for").eq("property_id", propertyId).gte("scheduled_for", `${today}T00:00:00`).lt("scheduled_for", `${tomorrow}T00:00:00`),
        supabase.from("pagos").select("id,reserva_id,monto,refunded_amount,estado,moneda,created_at").eq("property_id", propertyId).gte("created_at", `${today}T00:00:00`).lt("created_at", `${tomorrow}T00:00:00`),
        forecastEnabled?Promise.all([allRateRows(()=>supabase.from("habitaciones").select("id,tipo,activa,estado").eq("property_id",propertyId).eq("activa",true)),allRateRows(()=>supabase.from("reservas").select("id,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,fecha_entrada,fecha_salida,estado,no_show,tarifa_noche,moneda,canal_reserva,tipo_estadia,descuento_importe").eq("property_id",propertyId).lt("fecha_entrada",forecastEnd).gt("fecha_salida",forecastStart).neq("estado","cancelada")),allRateRows(()=>supabase.from("bloqueos").select("id,habitacion_id,fecha_desde,fecha_hasta").eq("property_id",propertyId).lt("fecha_desde",forecastEnd).gt("fecha_hasta",forecastStart)),supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle()]).then(([rooms,rows,blocks,prefs])=>{if(prefs.error)throw prefs.error;return{rooms,rows,blocks,baseCurrency:prefs.data?.settings?.preferences?.currency||"ARS"}}).catch(()=>({error:true})):Promise.resolve(null),
        deskEnabled?Promise.all([allRateRows(()=>supabase.from("reservas").select("id,numero_reserva,nombre_huesped,email_huesped,telefono_huesped,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,fecha_entrada,fecha_salida,estado,no_show,precio_total,moneda,cantidad_huespedes,canal_reserva,hora_llegada_estimada,hora_salida_estimada,notas,guest_profile_id,created_at,cancelled_at,tipo_estadia").eq("property_id",propertyId).neq("estado","fusionada").or(`and(fecha_entrada.lte.${selectedDay},fecha_salida.gte.${selectedDay}),and(created_at.gte.${selectedStart},created_at.lt.${selectedEnd}),and(cancelled_at.gte.${selectedStart},cancelled_at.lt.${selectedEnd})`)),allRateRows(()=>supabase.from("bloqueos").select("id,habitacion_id,fecha_desde,fecha_hasta").eq("property_id",propertyId).lte("fecha_desde",selectedDay).gt("fecha_hasta",selectedDay))]).then(([rows,blocks])=>({rows,blocks})).catch(()=>({error:true})):Promise.resolve(null),
      ])
      for (const result of [roomRes, resRes, pickupRes, hkRes, payTodayRes]) if (result.error) throw result.error

      const reservationRows = resRes.data || []
      const combined=[...new Map([...reservationRows,...(deskRes?.rows||[])].map(row=>[row.id,row])).values()]
      const ids = combined.map((row) => row.id)
      const profileIds = [...new Set(combined.map((row) => row.guest_profile_id).filter(Boolean))]
      let allPayments = []
      let profiles = []
      if (ids.length) {
        for(let i=0;i<ids.length;i+=100)allPayments.push(...await allRateRows(()=>supabase.from("pagos").select("id,reserva_id,monto,refunded_amount,estado,moneda").eq("property_id",propertyId).in("reserva_id",ids.slice(i,i+100))))
      }
      if (profileIds.length) {
        for(let i=0;i<profileIds.length;i+=100)profiles.push(...await allRateRows(()=>supabase.from("hotel_guest_profiles").select("id,vip_level,tags,language,preferences,notes").eq("property_id",propertyId).in("id",profileIds.slice(i,i+100))))
      }

      if (flight.current !== request) return
      // Commit all dependent data together. Never replace a successful snapshot with empty loading state.
      setSnapshot({ propertyId, rooms: roomRes.data || [], reservations: reservationRows,
        bookingActivity: (pickupRes.data || []).filter(validReservation), maintenance: maintRes.error ? [] : maintRes.data || [], maintenanceUnavailable: Boolean(maintRes.error),
        housekeeping: hkRes.data || [], paymentsToday: payTodayRes.data || [],
        reservationPayments: allPayments, guestProfiles: profiles, deskDay:selectedDay, deskRows:deskRes?.rows||[],deskBlocks:deskRes?.blocks||[],deskReady:Boolean(deskRes&&!deskRes.error),deskError:Boolean(deskRes?.error), forecastStart, forecastRooms:forecastRes?.rooms||[],forecastReservations:forecastRes?.rows||[],forecastBlocks:forecastRes?.blocks||[],forecastCurrency:forecastRes?.baseCurrency||"ARS",forecastReady:Boolean(forecastRes&&!forecastRes.error),forecastError:Boolean(forecastRes?.error) })
      setError("")
    } catch (err) {
      if (flight.current === request) setError(err?.message || "No se pudo cargar la operación de recepción.")
    } finally {
      if (flight.current === request) {
        flight.current = null
        if (request.pending) void load()
        else setRefreshing(false)
      }
    }
  }, [propertyId, maintenanceEnabled,forecastEnabled,deskOffset,deskEnabled,forecastOffset])

  useEffect(() => { load(); return () => { flight.current = null } }, [load])
  usePmsAutoRefresh(propertyId, load, ["reservas", "pagos", "habitaciones", "hotel_housekeeping_tasks", "hotel_maintenance_tickets", "hotel_guest_profiles","bloqueos"])

  const paymentByReservation = useMemo(() => {
    const map = new Map()
    for (const payment of reservationPayments) {
      if (!validPayment(payment)) continue
      const id = Number(payment.reserva_id)
      const net = Math.max(0, Number(payment.monto || 0) - Number(payment.refunded_amount || 0))
      map.set(id, (map.get(id) || 0) + net)
    }
    return map
  }, [reservationPayments])

  const roomById = useMemo(() => new Map(rooms.map((room) => [Number(room.id), room])), [rooms])
  const profileById = useMemo(() => new Map(guestProfiles.map((profile) => [String(profile.id), profile])), [guestProfiles])
  const enrich = useCallback((item) => {
    const ids = [...new Set([...roomIds(item),...(item.habitaciones_detalle||[]).map(r=>Number(r.habitacion_id)).filter(Boolean)])]
    const assigned = ids.map((id) => roomById.get(id)).filter(Boolean)
    const paid = paymentByReservation.get(Number(item.id)) || 0
    const total = Number(item.precio_total) || 0
    const profile = item.guest_profile_id ? profileById.get(String(item.guest_profile_id)) : null
    return {
      ...item,
      rooms: assigned,
      roomNames: assigned.map((room) => room.nombre),
      roomDirty: assigned.some((room) => room.estado === "sucia"),
      roomMaintenance: assigned.some((room) => room.estado === "mantenimiento"),
      paid,
      balance: Math.max(0, total - paid),
      vipLevel: profile?.vip_level || "",
      guestTags: Array.isArray(profile?.tags) ? profile.tags : [],
      guestLanguage: profile?.language || "",
      guestPreferences: profile?.preferences || {},
      guestProfileNotes: profile?.notes || "",
    }
  }, [roomById, paymentByReservation, profileById])

  const operationsByOffset = useMemo(() => {
    const result = {}
    for (const offset of [-1, 0, 1]) {
      const day = dateKey(offset)
      const valid = reservations.filter(validReservation)
      const arrivals = valid.filter((r) => r.fecha_entrada === day).map(enrich)
      const departures = valid.filter((r) => r.fecha_salida === day).map(enrich)
      const inhouse = valid.filter((r) => r.fecha_entrada <= day && r.fecha_salida > day && r.estado !== "finalizada").map(enrich)
      result[offset] = { day, arrivals, inhouse, departures }
    }
    return result
  }, [reservations, enrich])

  const bookingInsights = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, index) => {
      const offset = index - 6
      const key = dateKey(offset)
      const date = new Date(`${key}T12:00:00`)
      return {
        key,
        label: offset === 0 ? "Hoy" : new Intl.DateTimeFormat("es-AR", { weekday: "short" }).format(date).replace(".", ""),
        value: 0,
      }
    })
    const dayMap = new Map(days.map((day) => [day.key, day]))
    const channelMap = new Map()
    for (const reservation of bookingActivity) {
      const key = localDateKey(reservation.created_at)
      const day = dayMap.get(key)
      if (day) day.value += 1
      const channel = String(reservation.canal_reserva || "Directa").trim() || "Directa"
      channelMap.set(channel, (channelMap.get(channel) || 0) + 1)
    }
    const channels = [...channelMap.entries()]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5)
    const total = bookingActivity.length
    return {
      days,
      channels: channels.map((item) => ({ ...item, pct: total ? Math.round((item.value / total) * 100) : 0 })),
      total,
      today: days[days.length - 1]?.value || 0,
      previousSix: days.slice(0, 6).reduce((sum, day) => sum + day.value, 0),
    }
  }, [bookingActivity])

  const metrics = useMemo(() => {
    const today = dateKey(0)
    const valid = reservations.filter(validReservation)
    const arrivals = valid.filter((r) => r.fecha_entrada === today).length
    const departures = valid.filter((r) => r.fecha_salida === today).length
    const occupiedIds = new Set()
    for (const reservation of valid.filter((r) => r.fecha_entrada <= today && r.fecha_salida > today && r.estado !== "finalizada")) roomIds(reservation).forEach((id) => occupiedIds.add(id))
    const inhouse = occupiedIds.size
    const occupancy = rooms.length ? Math.min(100, (inhouse / rooms.length) * 100) : 0
    let checkDone = 0
    let checkTotal = 0
    for (const task of housekeeping) {
      const list = Array.isArray(task.checklist) ? task.checklist : []
      if (list.length) {
        checkTotal += list.length
        checkDone += list.filter((item) => item?.done === true).length
      } else {
        checkTotal += 1
        if (task.status === "done") checkDone += 1
      }
    }
    const currencyTotals = new Map(); for (const payment of paymentsToday.filter(validPayment)) { const currency=String(payment.moneda||"ARS").toUpperCase();currencyTotals.set(currency,(currencyTotals.get(currency)||0)+Math.max(0,Number(payment.monto||0)-Number(payment.refunded_amount||0))) }; const collectedByCurrency=[...currencyTotals].map(([currency,amount])=>({currency,amount}));const collected=collectedByCurrency.length===1?collectedByCurrency[0].amount:0
    return {
      arrivals,
      departures,
      inhouse,
      occupancy,
      maintenance: maintenance.length,
      urgent: maintenanceEnabled ? maintenance.filter((ticket) => ["urgent","high"].includes(ticket.priority)).length : 0,
      checkDone,
      checkTotal,
      checkPct: checkTotal ? Math.round((checkDone / checkTotal) * 100) : 0,
      collected,
      collectedByCurrency,
      dirty: rooms.filter((room) => room.estado === "sucia").length,
      ready: rooms.filter((room) => ["libre", "limpia", "inspeccionada"].includes(room.estado)).length,
      totalRooms: rooms.length,
    }
  }, [rooms, reservations, maintenance, housekeeping, paymentsToday, maintenanceEnabled])

  const selectedDay=dateKey(deskOffset)
  const deskReady=deskEnabled&&hasData&&snapshot.deskDay===selectedDay&&snapshot.deskReady
  const deskError=deskEnabled&&hasData&&snapshot.deskDay===selectedDay&&snapshot.deskError
  const deskOps=useMemo(()=>deskReady?buildReceptionDay(snapshot.deskRows.map(enrich),rooms,snapshot.deskBlocks,selectedDay,localDateKey):{day:selectedDay},[deskReady,snapshot,enrich,rooms,selectedDay])
  return { metrics, operationsByOffset, bookingInsights,deskReady,deskError,deskOps, forecastReady:forecastEnabled&&hasData&&snapshot.forecastStart===forecastDate(dateKey(0),forecastOffset)&&Boolean(snapshot.forecastReady),forecastError:forecastEnabled&&hasData&&snapshot.forecastStart===forecastDate(dateKey(0),forecastOffset)&&Boolean(snapshot.forecastError),forecastStart:forecastDate(dateKey(0),forecastOffset),forecastBlocks:hasData?snapshot.forecastBlocks:[],forecastCurrency:hasData?snapshot.forecastCurrency:"ARS",forecastRooms:hasData?snapshot.forecastRooms:[],forecastReservations:hasData?snapshot.forecastReservations:[], loading, refreshing, hasData, error, load, maintenanceUnavailable: maintenanceEnabled && hasData && Boolean(snapshot.maintenanceUnavailable) }
}
