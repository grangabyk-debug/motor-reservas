"use client"
import{useState,useEffect}from"react"
import{supabase}from"../../../../lib/supabase"
import { paidByReservation, reservationAmounts } from "../../core/paymentStatus.mjs"
import s from"./cashActions.module.css"
const RESERVATION_SELECT = "id,numero_reserva,nombre_huesped,fecha_entrada,fecha_salida,precio_total,subtotal,moneda,estado,no_show,no_show_penalty_amount,no_show_penalty_status"
const normalizeCurrency = value => String(value || "ARS").toUpperCase() === "USD" ? "USD" : "ARS"
const money = (value, currency = "ARS") => new Intl.NumberFormat("es-AR", { style: "currency", currency: normalizeCurrency(currency), maximumFractionDigits: 2 }).format(Number(value) || 0)
const fmtDate = value => value ? new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(`${String(value).slice(0, 10)}T12:00:00`)) : "—"
export default function SearchReservations({ propertyId, onSelect }) {
  const [query, setQuery] = useState("")
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!propertyId) return
    let cancelled = false
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const term = query.trim().replace(/[,%()]/g, " ")
        let request = supabase.from("reservas").select(RESERVATION_SELECT).eq("property_id", propertyId).neq("estado", "cancelada").order("created_at", { ascending: false }).limit(12)
        if (term.length >= 2) request = request.or(`nombre_huesped.ilike.%${term}%,numero_reserva.ilike.%${term}%`)
        const reservationRes = await request
        if (reservationRes.error) throw reservationRes.error
        const reservations = reservationRes.data || []
        const ids = reservations.map(row => row.id)
        let payments = []
        if (ids.length) {
          const paymentRes = await supabase.from("pagos").select("reserva_id,monto,estado,refunded_amount").eq("property_id", propertyId).in("reserva_id", ids)
          if (paymentRes.error) throw paymentRes.error
          payments = paymentRes.data || []
        }
        const paid = paidByReservation(payments)
        if (!cancelled) {
          setRows(reservations.map(row => {
            const { balance, payment } = reservationAmounts(row, paid.get(Number(row.id)) || 0)
            return { ...row, pending: Math.max(0, balance), payment }
          }))
        }
      } catch {
        if (!cancelled) setRows([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, 220)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [query, propertyId])

  return <div className={s.searchBox}>
    <input className={s.searchInput} value={query} onChange={event => setQuery(event.target.value)} autoFocus placeholder="Buscar huésped o número de reserva…" />
    <div className={s.results}>
      {loading ? <div className={s.empty}>Buscando reservas…</div> : rows.length ? rows.map(row => <button key={row.id} type="button" className={s.result} disabled={row.pending <= 0} onClick={() => onSelect(row.id)}>
        <span><b>{row.nombre_huesped}</b><small>{row.numero_reserva || `Reserva ${row.id}`} · {fmtDate(row.fecha_entrada)} → {fmtDate(row.fecha_salida)}</small></span>
        <strong>{row.pending > 0 ? `Pendiente ${money(row.pending, row.moneda)}` : row.payment === "free" ? "Sin cargo" : row.payment === "credit" ? "Saldo a favor" : "Pagada"}</strong>
      </button>) : <div className={s.empty}>No hay reservas para mostrar.</div>}
    </div>
  </div>
}
