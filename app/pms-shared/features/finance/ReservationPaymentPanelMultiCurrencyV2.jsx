"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { supabase } from "../../../../lib/supabase"
import { convertCurrency, pricingFromSettings } from "../../core/currency"
import ReservationPaymentChargeSelector from "./ReservationPaymentChargeSelector"
import SearchReservations from "./PaymentReservationSearch"
import useCashReceiptDrawer from "./useCashReceiptDrawer"
import { accountChargeBalance, verifyFreshChargeBalance, allocatePaymentParts, buildChargeLines, paidTotal, roundMoney, selectedBalance, validPayment, scopedPaymentLines, readFolioPaymentScope } from "./paymentChargeUtils"
import { reservationAmounts } from "../../core/paymentStatus.mjs"
import s from "./cashActions.module.css"
import {paymentChoices,resolvePaymentChoice,distinctPaymentBases,aliasPaymentNote} from "../../core/paymentMethodAliases.mjs"

const RESERVATION_SELECT = "id,numero_reserva,nombre_huesped,fecha_entrada,fecha_salida,precio_total,subtotal,moneda,estado,no_show,no_show_penalty_amount,no_show_penalty_status"
const CURRENCIES = ["ARS", "USD"]
const INVALID_PAYMENT_STATES = new Set(["anulado", "cancelado", "void", "rechazado", "cancelled"])

const normalize = value => String(value || "").trim().toLowerCase()
const normalizeCurrency = value => String(value || "ARS").toUpperCase() === "USD" ? "USD" : "ARS"
const isCashBase = method => normalize(method).includes("efect") || normalize(method) === "cash"
const numberValue = value => Math.max(0, Number(String(value ?? "").replace(",", ".")) || 0)
const money = (value, currency = "ARS") => new Intl.NumberFormat("es-AR", { style: "currency", currency: normalizeCurrency(currency), maximumFractionDigits: 2 }).format(Number(value) || 0)
const fmtDate = value => value ? new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(`${String(value).slice(0, 10)}T12:00:00`)) : "—"

export default function ReservationPaymentPanelMultiCurrencyV2({ propertyId, reservationId, initialFolioId = null, session: initialSession, onClose, onSaved, actualReceiptsOnly = false, advance = null }) {
  const drawer=useCashReceiptDrawer(propertyId,initialSession)
  const session=drawer.session
  const [reservation, setReservation] = useState(null)
  const [targetFolio,setTargetFolio]=useState(null)
  const [payments, setPayments] = useState([])
  const [folioItems, setFolioItems] = useState([])
  const [allocations, setAllocations] = useState([])
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const saveLock = useRef(false)
  const [error, setError] = useState("")
  const [method, setMethod] = useState("Efectivo")
  const [paymentCurrency, setPaymentCurrency] = useState("ARS")
  const [amount, setAmount] = useState("")
  const [reference, setReference] = useState("")
  const [note, setNote] = useState("")
  const [split, setSplit] = useState(false)
  const [parts, setParts] = useState([])
  const [cashReceived, setCashReceived] = useState("")
  const [propertySettings, setPropertySettings] = useState({})
  const [automaticFx, setAutomaticFx] = useState(null)
  const choices=useMemo(()=>{try{return paymentChoices(propertySettings.manual_payment_aliases,actualReceiptsOnly)}catch{return []}},[propertySettings,actualReceiptsOnly]),availableMethods=choices.map(c=>c.label),baseFor=label=>resolvePaymentChoice(choices,label),isCash=label=>isCashBase(baseFor(label))

  const pricing = pricingFromSettings(propertySettings)
  const fxRate = pricing.fxMode === "manual" ? Number(pricing.manualUsdArs || 0) : Number(automaticFx?.rate || 0)
  const fxSource = pricing.fxMode === "manual" ? "Manual" : automaticFx?.source || "BCRA"
  const fxAsOf = pricing.fxMode === "manual" ? new Date().toISOString().slice(0, 10) : automaticFx?.asOf || new Date().toISOString().slice(0, 10)
  const reservationCurrency = normalizeCurrency(reservation?.moneda)

  useEffect(() => {
    if (!propertyId) return
    let cancelled = false
    ;(async () => {
      try {
        const settingsRes = await supabase.from("property_settings").select("settings").eq("property_id", propertyId).maybeSingle()
        if (!cancelled && !settingsRes.error) setPropertySettings(settingsRes.data?.settings || {})
        if(advance)return
        const response = await fetch("/api/hotel/exchange-rate", { cache: "no-store" })
        const json = await response.json()
        if (!cancelled && response.ok) setAutomaticFx(json)
      } catch {
        if (!cancelled) setAutomaticFx(null)
      }
    })()
    return () => { cancelled = true }
  }, [propertyId,advance])

  const toReservation = useCallback((value, fromCurrency) => {
    const from = normalizeCurrency(fromCurrency)
    if (from === reservationCurrency) return roundMoney(value)
    const converted = convertCurrency(value, from, reservationCurrency, fxRate)
    return converted == null ? null : roundMoney(converted)
  }, [reservationCurrency, fxRate])

  const fromReservation = useCallback((value, toCurrency) => {
    const to = normalizeCurrency(toCurrency)
    if (to === reservationCurrency) return roundMoney(value)
    const converted = convertCurrency(value, reservationCurrency, to, fxRate)
    return converted == null ? null : roundMoney(converted)
  }, [reservationCurrency, fxRate])

  const loadReservation = useCallback(async id => {
    if (!propertyId || !id) return
    setLoading(true)
    setError("")
    try {
      const ensured = await supabase.rpc("hl_ensure_reservation_folios", { p_reservation_id: Number(id) })
      if (ensured.error) throw ensured.error
      const [reservationRes, paymentRes, itemRes, allocationRes] = await Promise.all([
        supabase.from("reservas").select(RESERVATION_SELECT).eq("property_id", propertyId).eq("id", Number(id)).single(),
        supabase.from("pagos").select("id,reserva_id,monto,metodo,moneda,payment_currency,payment_amount,fx_rate,fx_source,fx_as_of,estado,refunded_amount,created_at").eq("property_id", propertyId).eq("reserva_id", Number(id)).order("created_at", { ascending: false }),
        supabase.from("hotel_folio_items").select("id,folio_id,source_type,source_key,description,detail,service_date,total,currency,status,created_at").eq("property_id", propertyId).eq("reservation_id", Number(id)).order("created_at", { ascending: true }),
        supabase.from("hotel_folio_item_payment_allocations").select("folio_item_id,payment_id,amount").eq("property_id", propertyId).eq("reservation_id", Number(id)),
      ])
      if (reservationRes.error) throw reservationRes.error
      if (paymentRes.error) throw paymentRes.error
      if (itemRes.error) throw itemRes.error
      if (allocationRes.error) throw allocationRes.error

      const row = reservationRes.data
      const pays = paymentRes.data || []
      const items = itemRes.data || []
      const itemAllocations = allocationRes.data || []
      const lines = buildChargeLines(items, itemAllocations, pays, reservationAmounts(row).total)
      const code = normalizeCurrency(row.moneda)
      const scope = initialFolioId ? await readFolioPaymentScope(supabase,propertyId,id,initialFolioId,lines,items,code) : null
      setTargetFolio(scope?.folio||null)
      const selectable = new Set((scope?.lines||lines).filter(line => line.remaining > .009 && (!advance || line.sourceType==="lodging")).map(line => String(line.id)))
      const selectedDue = selectedBalance(lines, selectable)

      setReservation(row)
      setPayments(pays)
      setFolioItems(items)
      setAllocations(itemAllocations)
      setSelectedIds(selectable)
      setPaymentCurrency(code)
      setAmount(selectedDue ? String(advance ? Math.min(advance.pending,selectedDue) : selectedDue) : "")
      setReference("")
      if(advance)setMethod("Transferencia bancaria")
      setNote(advance ? "Anticipo de alojamiento · Solicitud "+advance.version : "")
      setSplit(false)
      setParts([])
      setCashReceived("")
    } catch (err) {
      setError(err?.message || "No se pudo cargar la reserva para cobrar.")
    } finally {
      setLoading(false)
    }
  }, [propertyId, initialFolioId, advance])

  useEffect(() => {
    setReservation(null)
    setTargetFolio(null)
    setPayments([])
    setFolioItems([])
    setAllocations([])
    setSelectedIds(new Set())
    setError("")
    if (reservationId) loadReservation(reservationId)
  }, [reservationId, loadReservation])

  const paid = useMemo(() => paidTotal(payments), [payments])
  const total = reservationAmounts(reservation || {}).total
  const pending = roundMoney(Math.max(0, total - paid))
  const lines = useMemo(() => buildChargeLines(folioItems, allocations, payments, total), [folioItems, allocations, payments, total])
  const account = accountChargeBalance(lines, total, payments)
  const visibleLines = useMemo(()=>scopedPaymentLines(lines,initialFolioId),[lines,initialFolioId])
  const selectedDue = useMemo(() => selectedBalance(lines, selectedIds), [lines, selectedIds])
  const selectedLines = useMemo(() => lines.filter(line => selectedIds.has(String(line.id))), [lines, selectedIds])

  const paymentAmount = numberValue(amount)
  const rawSingleApplied = reservation ? toReservation(paymentAmount, paymentCurrency) : 0
  const roundingTolerance = reservationCurrency === "ARS" && paymentCurrency === "USD" ? Math.max(.011, fxRate / 200) : .011
  const singleApplied = rawSingleApplied != null && rawSingleApplied > 0 && paymentCurrency !== reservationCurrency && Math.abs(rawSingleApplied - selectedDue) <= roundingTolerance ? roundMoney(selectedDue) : rawSingleApplied
  const singleFxReady = paymentCurrency === reservationCurrency || fxRate > 0
  const singleValid = (!advance || (Number(singleApplied)<=advance.pending && paymentCurrency===advance.currency)) && Boolean(baseFor(method)) && singleFxReady && Number(singleApplied) > 0 && Number(singleApplied) <= selectedDue && Number(singleApplied) <= pending && account.consistent

  const resolvedParts = useMemo(() => {
    if (!split || !reservation || !parts.length) return []
    let used = 0
    return parts.map((part, index) => {
      const code = normalizeCurrency(part.currency)
      const last = index === parts.length - 1
      if (last) {
        const applied = roundMoney(Math.max(0, selectedDue - used))
        const physical = fromReservation(applied, code)
        return { ...part, currency: code, amount: physical == null ? 0 : physical, applied }
      }
      const physical = numberValue(part.amount)
      const applied = toReservation(physical, code)
      if (applied != null) used = roundMoney(used + applied)
      return { ...part, currency: code, amount: physical, applied: applied == null ? 0 : applied }
    })
  }, [split, reservation, parts, selectedDue, toReservation, fromReservation])

  const splitTotal = roundMoney(resolvedParts.reduce((sum, part) => sum + Number(part.applied || 0), 0))
  const splitValid = split && resolvedParts.length >= 2 && resolvedParts.every(part => part.method && part.amount > 0 && part.applied > 0 && (part.currency === reservationCurrency || fxRate > 0)) && distinctPaymentBases(choices,resolvedParts) && splitTotal === selectedDue && selectedDue <= pending && account.consistent
  const cashPart = split ? resolvedParts.find(part => isCash(part.method)) : isCash(method) ? { currency: paymentCurrency, amount: paymentAmount, applied: singleApplied } : null
  const cashTarget = Number(cashPart?.amount || 0)
  const received = numberValue(cashReceived)
  const cashValid = !cashPart || !cashReceived || received >= cashTarget
  const change = Math.max(0, received - cashTarget)

  function applySelection(next) {
    const due = selectedBalance(lines, next)
    if (saving) return
    setSelectedIds(next)
    setSplit(false)
    setParts([])
    const physical = fromReservation(due, paymentCurrency)
    setAmount(physical == null ? "" : String(physical || ""))
    setCashReceived("")
    setError("")
  }

  function toggleCharge(id) {
    if(!visibleLines.some(line=>String(line.id)===String(id)))return
    const next = new Set(selectedIds)
    next.has(String(id)) ? next.delete(String(id)) : next.add(String(id))
    applySelection(next)
  }

  function toggleAllCharges() {
    const unpaidIds = visibleLines.filter(line => line.remaining > .009).map(line => String(line.id))
    const allSelected = unpaidIds.length && unpaidIds.every(id => selectedIds.has(id))
    applySelection(allSelected ? new Set() : new Set(unpaidIds))
  }

  function changeSingleCurrency(code) {
    const next = normalizeCurrency(code)
    setPaymentCurrency(next)
    const physical = fromReservation(selectedDue, next)
    setAmount(physical == null ? "" : String(physical || ""))
    setCashReceived("")
  }

  function enableSplit() {
    if (selectedDue <= 0) return
    const firstMethod = baseFor(method)?method:availableMethods[0]
    const secondMethod = availableMethods.find(item => baseFor(item)!==baseFor(firstMethod));if(!firstMethod||!secondMethod)return
    const halfApplied = roundMoney(selectedDue / 2)
    const halfPhysical = fromReservation(halfApplied, paymentCurrency)
    setParts([
      { method: firstMethod, currency: paymentCurrency, amount: halfPhysical == null ? 0 : halfPhysical },
      { method: secondMethod, currency: reservationCurrency, amount: 0 },
    ])
    setSplit(true)
    setCashReceived("")
  }

  function disableSplit() {
    setSplit(false)
    setParts([])
    const physical = fromReservation(selectedDue, paymentCurrency)
    setAmount(physical == null ? "" : String(physical || ""))
    setCashReceived("")
  }

  function updatePart(index, patch) {
    setParts(current => current.map((part, i) => i === index ? { ...part, ...patch } : part))
    setCashReceived("")
  }

  function addPart() {
    setParts(current => {
      if (current.length >= 4) return current
      const used = new Set(current.map(part => baseFor(part.method)))
      const nextMethod = availableMethods.find(item => !used.has(baseFor(item)))
      if (!nextMethod) return current
      return [...current.slice(0, -1), { method: nextMethod, currency: reservationCurrency, amount: 0 }, current[current.length - 1]]
    })
  }

  function removePart(index) {
    setParts(current => current.length <= 2 ? current : current.filter((_, i) => i !== index))
    setCashReceived("")
  }

  async function save() {
    if (!reservation || saving || saveLock.current) return
    saveLock.current = true
    setSaving(true)
    setError("")
    try {
      if (!account.consistent || selectedDue > pending) throw new Error("Los cargos no coinciden con el saldo de la reserva. Revisá el folio antes de cobrar.")
      if (selectedDue <= 0) throw new Error("Seleccioná al menos un cargo pendiente para cobrar.")
      if(initialFolioId&&(!targetFolio||selectedLines.some(line=>String(line.folioId)!==String(initialFolioId))))throw new Error("La selección contiene cargos de otro folio.")
      const finalParts = split ? resolvedParts : [{ method, currency: paymentCurrency, amount: paymentAmount, applied: roundMoney(singleApplied || 0) }]
      if (split && !splitValid) throw new Error("El pago dividido debe completar exactamente los cargos seleccionados y usar medios diferentes.")
      if (!split && !singleValid) throw new Error(`El pago no puede superar ${money(selectedDue, reservationCurrency)}.`)
      if(finalParts.some(part=>!baseFor(part.method)))throw new Error("Seleccioná un medio de cobro disponible.");const fresh=await supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle();if(fresh.error)throw fresh.error;const latest=paymentChoices(fresh.data?.settings?.manual_payment_aliases,actualReceiptsOnly);if(finalParts.some(part=>resolvePaymentChoice(latest,part.method)!==baseFor(part.method)))throw Error("Cambió el catálogo de medios. Cerrá y abrí el cobro para volver a elegir.")
      if (finalParts.some(part => isCash(part.method)) && !session) throw new Error("Para cobrar en efectivo primero tenés que abrir la caja del turno.")
      if (!cashValid) throw new Error(`El efectivo recibido es menor al importe a cobrar. Faltan ${money(cashTarget - received, cashPart.currency)}.`)

      const userRes = await supabase.auth.getUser()
      if (userRes.error) throw userRes.error
      const user = userRes.data?.user
      if (!user) throw new Error("No se pudo identificar al usuario actual.")

      const allocationRows = allocatePaymentParts(lines, selectedIds, finalParts.map(part => part.applied))
      const chargeLabel = selectedLines.map(line => line.name).join(" + ")
      const payloads = finalParts.map((part, index) => {
        const cross = normalizeCurrency(part.currency) !== reservationCurrency
        const actualCurrency = normalizeCurrency(part.currency)
        const cashLabel = isCash(part.method) && cashReceived ? `Recibido ${money(received, actualCurrency)} · vuelto ${money(Math.max(0, received - part.amount), actualCurrency)}` : null
        return {
          user_id: user.id,
          created_by: user.id,
          property_id: propertyId,
          reserva_id: Number(reservation.id),
          monto: roundMoney(part.applied),
          metodo: baseFor(part.method),
          moneda: reservationCurrency,
          payment_currency: actualCurrency,
          payment_amount: roundMoney(part.amount),
          fx_rate: cross ? fxRate : 1,
          fx_source: cross ? fxSource : "Misma moneda",
          fx_as_of: cross ? fxAsOf : null,
          estado: "confirmado",
          source: "manual",
          cash_session_id: isCash(part.method) ? session?.id || null : null,
          provider: null,
          referencia: reference.trim() || null,
          charge_allocations: allocationRows[index],
          nota: [note.trim() || `Cobro desde Caja diaria · ${reservation.numero_reserva || reservation.id}`, `Cargos: ${chargeLabel}`, aliasPaymentNote(part.method,baseFor(part.method)), cross ? `Recibido ${money(part.amount, actualCurrency)} · aplica ${money(part.applied, reservationCurrency)} · TC ${fxRate}` : null, cashLabel].filter(Boolean).join(" · "),
        }
      })

      if(advance){
        const {data:current,error:readError}=await supabase.rpc("hl_starter_advance",{pid:propertyId,rid:Number(reservation.id),op:"read",arg:{}})
        if(readError||!current?.eligible||!current.active||!current.same_currency||current.version!==advance.version||
          current.currency!==paymentCurrency||current.total!==advance.total||current.arrival!==advance.arrival||current.covered!==advance.covered||
          current.available<advance.pending||split||singleApplied>advance.pending||selectedLines.some(line=>line.sourceType!=="lodging"))
          throw Error("Cambió la seña o el saldo. Volvé al folio y revisá el anticipo.")
      }
      await verifyFreshChargeBalance(supabase, propertyId, reservation.id, total, paid, lines, reservationCurrency, Boolean(reservation.no_show))
      if(initialFolioId)await readFolioPaymentScope(supabase,propertyId,reservation.id,initialFolioId,lines,folioItems,reservationCurrency)
      const insertRes = await supabase.from("pagos").insert(payloads).select("id,reserva_id,monto,metodo,moneda,payment_currency,payment_amount,fx_rate,estado,created_at")
      if (insertRes.error) throw insertRes.error
      const savedPayments = insertRes.data || []
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("hl:pms-payment-updated", { detail: { reservationId: Number(reservation.id), paymentIds: savedPayments.map(row => row.id) } }))
        window.dispatchEvent(new CustomEvent("hl:pms-toast", { detail: { title: split ? "Pago dividido registrado" : "Pago registrado", message: `${reservation.nombre_huesped} · ${finalParts.map(part => `${part.method} ${money(part.amount, part.currency)}`).join(" + ")}.` } }))
      }
      onSaved?.({ payment: savedPayments[0], payments: savedPayments, reservation })
    } catch (err) {
      setError(err?.message || "No se pudo registrar el pago.")
    } finally {
      saveLock.current = false
      setSaving(false)
    }
  }

  const fxCaption = fxRate > 0 ? `1 USD = ${money(fxRate, "ARS")} · ${fxSource}${fxAsOf ? ` · ${fxAsOf}` : ""}` : "Cotización USD/ARS no disponible"

  return <div className={s.overlay} role="dialog" aria-modal="true" aria-label="Cobrar reserva">
    <section className={`${s.panel} ${s.panelWide}`}>
      <header className={s.panelHeader}>
        <div><small>{advance?"SEÑA · ANTICIPO DE ALOJAMIENTO":"CAJA DIARIA · COBRO MULTIMONEDA"}</small><h2>{reservation ? `Cobrar a ${reservation.nombre_huesped}` : "Cobrar una reserva"}</h2><p>{reservation ? `Reserva ${reservation.numero_reserva || reservation.id} · saldo contable en ${reservationCurrency}` : "Buscá al huésped o la reserva."}</p></div>
        <button type="button" className={s.close} disabled={saving} aria-label="Cerrar registro de pago" onClick={onClose}>×</button>
      </header>
      <div className={s.body}>
        {error ? <div className={s.alert}>{error}</div> : null}
        {loading ? <div className={s.empty}>Cargando cuenta…</div> : !reservation ? initialFolioId?<div className={s.empty}>No se pudo abrir el folio. <button type="button" onClick={()=>loadReservation(reservationId)}>Reintentar</button></div>:<SearchReservations propertyId={propertyId} onSelect={loadReservation} /> : <>
          <div className={s.account}>
            <div className={s.accountHeader}><div><b>{reservation.nombre_huesped}</b><small>Reserva {reservation.numero_reserva || reservation.id} · {fmtDate(reservation.fecha_entrada)} → {fmtDate(reservation.fecha_salida)}</small></div><strong>{money(total, reservationCurrency)}</strong></div>
            {targetFolio&&<p className={s.hint}><b>Folio: {targetFolio.label}</b> · Sólo cargos de esta cuenta.</p>}
            {advance?<p className={s.hint}>Solo alojamiento · Podés registrar hasta <b>{money(Math.min(advance.pending,selectedDue),reservationCurrency)}</b> del anticipo recibido.</p>:<ReservationPaymentChargeSelector lines={visibleLines} selectedIds={selectedIds} onToggle={toggleCharge} onToggleAll={toggleAllCharges} selectedTotal={selectedDue} currency={reservationCurrency} />}
          </div>

          <div className={s.moneyHero}>
            <article><span>{reservation.no_show ? "Penalidad por ausencia" : "Total"}</span><b>{money(total, reservationCurrency)}</b><small>{reservation.no_show && !total ? "Sin cargo" : "Cuenta completa"}</small></article>
            <article className={s.paid}><span>Pagado</span><b>{money(paid, reservationCurrency)}</b><small>{payments.filter(validPayment).length} pago{payments.filter(validPayment).length === 1 ? "" : "s"}</small></article>
            <article className={s.due}><span>Pendiente</span><b>{money(pending, reservationCurrency)}</b><small>Saldo de la reserva</small></article>
          </div>

          {!account.consistent ? <div className={s.alert} role="alert">Los cargos no coinciden con el saldo de la reserva. Revisá el folio antes de registrar un pago.</div> : null}
          {pending > 0 && account.consistent ? <>
            {!advance&&<><p className={s.hint}><b>Moneda de la reserva: {reservationCurrency}.</b> {fxCaption}. Podés recibir ARS o USD y el saldo queda siempre en la moneda original.</p>
            <div className={s.footer} style={{ justifyContent: "space-between", marginTop: 0, marginBottom: 12, paddingTop: 0, borderTop: 0 }}>
              <b style={{ fontSize: 11 }}>{split ? "Pago dividido" : "Un medio de pago"}</b>
              <button type="button" className={s.secondary} disabled={saving || selectedDue <= 0} onClick={split ? disableSplit : enableSplit}>{split ? "Usar un solo medio" : "Dividir pago"}</button>
            </div></>}

            {!split ? <div className={s.formGrid}>
              <label className={s.field}><span>Medio de pago</span><select value={method} onChange={event => { setMethod(event.target.value); setCashReceived("") }}>{availableMethods.map(item => <option key={item}>{item}</option>)}</select></label>
              <label className={s.field}><span>Moneda recibida</span><select disabled={!!advance} value={paymentCurrency} onChange={event => changeSingleCurrency(event.target.value)}>{CURRENCIES.map(code => <option key={code}>{code}</option>)}</select></label>
              <label className={s.field}><span>Importe recibido ({paymentCurrency})</span><input type="number" min="0.01" step="0.01" value={amount} onChange={event => { setAmount(event.target.value); setCashReceived("") }} /><div className={s.quickAmount}><button type="button" disabled={selectedDue <= 0 || saving || !singleFxReady} onClick={() => { const value = fromReservation(advance ? Math.min(advance.pending,selectedDue) : selectedDue, paymentCurrency); setAmount(value == null ? "" : String(value)); setCashReceived("") }}>{advance?"Completar anticipo":"Cobrar selección completa"}</button></div>{paymentCurrency !== reservationCurrency && singleApplied ? <small>Aplica {money(singleApplied, reservationCurrency)} a la reserva.</small> : null}</label>
              <label className={s.field}><span>Referencia</span><input value={reference} onChange={event => setReference(event.target.value)} placeholder="Banco, billetera, cupón…" /></label>
              <label className={`${s.field} ${s.fieldFull}`}><span>Nota</span><input value={note} onChange={event => setNote(event.target.value)} placeholder="Opcional" /></label>
            </div> : <div style={{ display: "grid", gap: 10 }}>
              {resolvedParts.map((part, index) => {
                const auto = index === resolvedParts.length - 1
                return <div key={index} className={s.formGrid} style={{ padding: 10, border: "1px solid var(--line)", borderRadius: 12 }}>
                  <label className={s.field}><span>Medio {index + 1}</span><select value={parts[index]?.method || part.method} onChange={event => updatePart(index, { method: event.target.value })}>{availableMethods.map(item => <option key={item}>{item}</option>)}</select></label>
                  <label className={s.field}><span>Moneda</span><select value={parts[index]?.currency || part.currency} onChange={event => updatePart(index, { currency: event.target.value })}>{CURRENCIES.map(code => <option key={code}>{code}</option>)}</select></label>
                  {auto ? <div className={s.field}><span>Resto automático</span><b>{money(part.amount, part.currency)}</b><small>Aplica {money(part.applied, reservationCurrency)}</small></div> : <label className={s.field}><span>Importe recibido</span><input type="number" min="0.01" step="0.01" value={parts[index]?.amount ?? ""} onChange={event => updatePart(index, { amount: event.target.value })} />{part.currency !== reservationCurrency ? <small>Aplica {money(part.applied, reservationCurrency)}</small> : null}</label>}
                  {parts.length > 2 ? <div className={s.field}><span>&nbsp;</span><button type="button" className={s.secondary} onClick={() => removePart(index)}>Quitar</button></div> : null}
                </div>
              })}
              {parts.length < 4 ? <button type="button" className={s.secondary} onClick={addPart}>+ Agregar otro medio</button> : null}
              <p className={s.hint}>{splitValid ? `Pago completo · ${money(splitTotal, reservationCurrency)}` : `La suma debe completar ${money(selectedDue, reservationCurrency)}.`}</p>
              <div className={s.formGrid}><label className={s.field}><span>Referencia</span><input value={reference} onChange={event => setReference(event.target.value)} /></label><label className={s.field}><span>Nota</span><input value={note} onChange={event => setNote(event.target.value)} /></label></div>
            </div>}

            {cashPart ? <div style={{ marginTop: 12 }} className={s.formGrid}>
              <label className={s.field}><span>Efectivo recibido ({cashPart.currency})</span><input type="number" min="0" step="0.01" value={cashReceived} onChange={event => setCashReceived(event.target.value)} placeholder={String(cashTarget)} /></label>
              <div className={s.field}><span>Vuelto</span><b>{cashReceived ? money(change, cashPart.currency) : "—"}</b><small>Parte en efectivo: {money(cashTarget, cashPart.currency)}</small></div>
            </div> : null}
            {cashPart&&drawer.shifts.length>1?<label className={s.field}><span>Caja que recibe el efectivo</span><select value={drawer.choice} disabled={saving} onChange={e=>drawer.setChoice(e.target.value)}><option value="">Seleccioná una caja abierta</option>{drawer.shifts.map(r=><option key={r.id} value={r.id}>{r.drawer_name||"Caja principal"}</option>)}</select></label>:cashPart&&session?<p className={s.hint}><b>Caja que recibe el efectivo:</b> {session.drawer_name||"Caja principal"}</p>:null}
            {cashPart && !session ? <p className={s.hint}>{drawer.error||(!drawer.ready?"Consultando cajas…":drawer.shifts.length?"Seleccioná la caja que recibe el efectivo.":"La caja está cerrada. Abrila antes de registrar un cobro en efectivo.")}</p> : null}
          </> : pending <= 0 && account.consistent ? <p className={s.hint}>La cuenta está saldada.</p> : null}

          <p className={s.hint} aria-live="polite"><b>Saldo después de este cobro:</b> {money(Math.max(0, roundMoney(pending - (split ? (splitValid ? splitTotal : 0) : (singleValid ? singleApplied : 0)))), reservationCurrency)}. El saldo actual no cambia hasta registrar el pago.</p>
          <div className={s.footer}>
            {!initialFolioId&&<button type="button" className={s.secondary} onClick={() => setReservation(null)}>Cambiar reserva</button>}
            <button type="button" className={s.secondary} disabled={saving} onClick={onClose}>Cancelar</button>
            <button type="button" className={s.save} disabled={saving || !account.consistent || (cashPart && !session) || pending <= 0 || selectedDue <= 0 || (split ? !splitValid : !singleValid) || !cashValid} onClick={save}>{saving ? "Registrando…" : split ? "Registrar pago dividido" : advance?"Registrar anticipo":"Registrar pago"}</button>
          </div>
        </>}
      </div>
    </section>
  </div>
}
