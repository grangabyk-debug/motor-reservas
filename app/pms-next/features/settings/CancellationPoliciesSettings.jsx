"use client"
import{confirmPms}from"../../core/pmsConfirm"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{SaveChanges,usePendingChanges,confirmDiscardAsync}from"../../core/SaveChanges"
import{changed}from"../../core/editState.mjs"

import { useCallback, useEffect, useRef, useState } from "react"
import { supabase } from "../../../../lib/supabase"
import ui from "./cancellation-policies.module.css"
import { ruleRanges, newThreshold, validateRules, ruleChargeLabel } from "./cancellationRuleRanges.mjs"
import {replacementOptions,requiresPolicyReplacement,validReplacement,NO_DEFAULT} from "./cancellationPolicyLifecycle.mjs"

const TYPES = {
  flexible: "Flexible",
  prepaid_flexible: "Prepaga Flexible",
  non_refundable: "No Reembolsable",
  custom: "Personalizada",
}

const CHARGES = {
  none: "Sin cargo",
  fixed: "Importe fijo",
  percent: "Porcentaje del total",
  nights: "Noches",
}

const EMPTY_RULE = { min_days_before: 0, charge_type: "none", value: 0 }

const blank = currency => ({
  code: `POL-${Date.now().toString().slice(-6)}`,
  name: "Nueva política",
  description: "",
  policy_type: "custom",
  language: "es-AR",
  currency: currency || "ARS",
  cancellation_rules: [{ ...EMPTY_RULE }],
  no_show_rule: { charge_type: "none", value: 0 },
  early_checkout_rule: { charge_type: "none", value: 0 },
  prepayment_required: false,
  prepayment_percent: 0,
  active: true,
  is_default: false,
  visible_in_booking_engine: true,
})

const num = value => Math.max(0, Number(value) || 0)

function chargeHelp(rule, currency) {
  if (rule.charge_type === "fixed") return `Importe expresado en ${currency}.`
  if (rule.charge_type === "percent") return "Porcentaje sobre el total de la reserva."
  if (rule.charge_type === "nights") return "Cantidad de noches a tarifa de la reserva."
  return "No se cobra penalidad."
}

function ChargeEditor({ title, icon, value, onChange, currency, disabled }) {
  const rule = value || { charge_type: "none", value: 0 }
  return (
    <div className={ui.chargeCard}>
      <div><span className={ui.chargeIcon}>{icon}</span><span className={ui.chargeTitle}>{title}</span></div>
      <div className={ui.chargeFields}>
        <label className={ui.field}>
          Tipo
          <select disabled={disabled} value={rule.charge_type || "none"} onChange={e => onChange({ ...rule, charge_type: e.target.value, value: e.target.value === "none" ? 0 : rule.value || 0 })}>
            {Object.entries(CHARGES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className={ui.field}>
          Valor
          <input disabled={disabled || rule.charge_type === "none"} type="number" min="0" step={rule.charge_type === "fixed" ? "1" : "0.01"} value={rule.value || 0} onChange={e => onChange({ ...rule, value: num(e.target.value) })} />
        </label>
      </div>
      <small className={ui.chargeHelp}>{chargeHelp(rule, currency)}</small>
    </div>
  )
}

function DefaultPolicyDialog({ pending, options, onConfirm, onCancel, saving, error }) {
  const dialogRef = useRef(null)
  const [choice, setChoice] = useState("")
  useEffect(() => {
    const node = dialogRef.current
    if (node && !node.open) node.showModal()
    return () => { if (node?.open) node.close() }
  }, [])
  const deleting = pending.kind === "delete"
  const title = deleting ? "Eliminar política predeterminada" : pending.kind === "deactivate" ? "Desactivar política predeterminada" : "Quitar política predeterminada"
  return (
    <dialog ref={dialogRef} className={ui.policyDialog} aria-labelledby="hl-policy-dialog-title" aria-describedby="hl-policy-dialog-description" onCancel={event => { event.preventDefault(); if (!saving) onCancel() }}>
      <div className={ui.dialogHeading}><span className={ui.dialogIcon} aria-hidden="true">!</span><h3 id="hl-policy-dialog-title">{title}</h3></div>
      <p id="hl-policy-dialog-description">Te recomendamos elegir otra para definir las condiciones de las nuevas reservas. Sin predeterminada, el motor puede usar otra política pública disponible.</p>
      {options.length > 0 ? <label className={ui.field}>Nueva política predeterminada<select value={choice} disabled={saving} onChange={event => setChoice(event.target.value)}><option value="">Seleccioná una política</option>{options.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label> : <p className={ui.dialogNote}>No hay otra política activa y visible en el motor.</p>}
      <small className={ui.dialogNote}>{deleting ? "Las reservas existentes conservan sus condiciones." : "El cambio se confirma al guardar la política."}</small>
      {error && <div className={ui.dialogError} role="alert">{error}</div>}
      <div className={ui.dialogActions}>
        <button type="button" className={ui.ghostButton} disabled={saving} onClick={onCancel}>Cancelar</button>
        <button type="button" className={ui.ghostButton} disabled={saving} onClick={() => onConfirm(NO_DEFAULT)}>{deleting ? "Eliminar sin predeterminada" : "Sin predeterminada"}</button>
        {options.length > 0 && <button type="button" className={ui.saveButton} disabled={saving || !validReplacement(options, choice)} onClick={() => onConfirm(choice)}>{saving ? "Guardando…" : deleting ? "Eliminar y asignar" : "Aplicar"}</button>}
      </div>
    </dialog>
  )
}

export default function CancellationPoliciesSettings({ propertyId, currency = "ARS", canEdit = false }) {
  const [policies, setPolicies] = useState([])
  const [selectedId, setSelectedId] = useState("")
  const [form, setForm] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const [editorTab, setEditorTab] = useState("general")
  const [baseline,setBaseline]=useState(null),[replacementId,setReplacementId]=useState(""),[pendingLifecycle,setPendingLifecycle]=useState(null)
  const formDirty=Boolean(canEdit&&form&&(!form.id||changed(form,baseline))),dirty=formDirty,currentDefault=Boolean(baseline?.is_default)
  const replacements=replacementOptions(policies,form?.id),needsReplacement=requiresPolicyReplacement(baseline,form),replacementReady=!needsReplacement||validReplacement(replacements,replacementId)
  function resetLifecycle(){setReplacementId("");setPendingLifecycle(null)}
  function requestPolicyChange(next, kind) {
    setError("")
    if (requiresPolicyReplacement(baseline, next) && (!needsReplacement || !replacementReady)) {
      setPendingLifecycle({ kind, next })
      return
    }
    if (!requiresPolicyReplacement(baseline, next)) setReplacementId("")
    setForm(next)
  }
  function confirmLifecycle(decision) {
    if (!pendingLifecycle || !validReplacement(replacements,decision)) return
    if (pendingLifecycle.kind === "delete") { remove(decision); return }
    setForm(pendingLifecycle.next)
    setReplacementId(decision)
    setPendingLifecycle(null)
  }
  const clearDirty=usePendingChanges("settings",dirty||saving,()=>{setForm(baseline?structuredClone(baseline):null);setSelectedId(baseline?.id||"");resetLifecycle();setError("")})

  const load = useCallback(async (preferredId = selectedId) => {
    if (!propertyId) return
    setLoading(true)
    setError("")
    try {
      const { data, error: readError } = await supabase
        .from("hotel_cancellation_policies")
        .select("*")
         .eq("property_id", propertyId)
        .is("archived_at",null)
        .order("is_default", { ascending: false })
        .order("name")
      if (readError) throw readError
      const rows = data || []
      resetLifecycle();setPolicies(rows)
      const chosen = rows.find(row => String(row.id) === String(preferredId)) || rows[0] || null
      setSelectedId(chosen?.id || "")
      setForm(chosen ? structuredClone(chosen) : null);setBaseline(chosen ? structuredClone(chosen) : null)
    } catch (err) {
      setError(err?.message || "No se pudieron cargar las políticas.")
    } finally {
      setLoading(false)
    }
  }, [propertyId, selectedId])

  useEffect(() => { load() }, [propertyId])

  async function choose(row) {
    if (saving || !await confirmDiscardAsync(dirty)) return
    resetLifecycle();setEditorTab("general")
    setSelectedId(row.id)
    setForm(structuredClone(row));setBaseline(structuredClone(row))
    setError("")
  }

  async function newPolicy() {
    if (saving || !await confirmDiscardAsync(dirty)) return
    resetLifecycle();setEditorTab("general")
    const next = blank(currency)
    setSelectedId("")
    setForm(next);setBaseline(null)
    setError("")
  }

  function updateRule(index, patch) {
    setForm(current => ({
      ...current,
      cancellation_rules: (current.cancellation_rules || []).map((rule, i) => i === index ? { ...rule, ...patch } : rule),
    }))
  }

  async function save() {
    if (!canEdit || !form || !formDirty || saving || !replacementReady) return
    setSaving(true)
    setError("")
    try {
      if (!String(form.name || "").trim()) throw new Error("Ingresá un nombre para la política.")
      if (!String(form.code || "").trim()) throw new Error("Ingresá un código identificador.")

      const ruleError = validateRules(form.cancellation_rules || [])
      if (ruleError) throw new Error(ruleError)
      const visibleInBookingEngine = form.visible_in_booking_engine !== false
      const cleanRules = (form.cancellation_rules || [])
        .map(rule => ({
          min_days_before: Math.max(0, Number(rule.min_days_before) || 0),
          charge_type: rule.charge_type || "none",
          value: rule.charge_type === "none" ? 0 : num(rule.value),
        }))
        .sort((a, b) => b.min_days_before - a.min_days_before)

      const payload = {
        property_id: propertyId,
        code: String(form.code).trim().toUpperCase(),
        name: String(form.name).trim(),
        description: String(form.description || "").trim() || null,
        policy_type: form.policy_type || "custom",
        language: form.language || "es-AR",
        currency: form.currency || currency || "ARS",
        cancellation_rules: cleanRules,
        no_show_rule: {
          charge_type: form.no_show_rule?.charge_type || "none",
          value: form.no_show_rule?.charge_type === "none" ? 0 : num(form.no_show_rule?.value),
        },
        early_checkout_rule: {
          charge_type: form.early_checkout_rule?.charge_type || "none",
          value: form.early_checkout_rule?.charge_type === "none" ? 0 : num(form.early_checkout_rule?.value),
        },
        prepayment_required: Boolean(form.prepayment_required),
        prepayment_percent: form.prepayment_required ? Math.min(100, num(form.prepayment_percent)) : 0,
        active: form.active !== false,
        visible_in_booking_engine: visibleInBookingEngine,
        is_default: form.active !== false && visibleInBookingEngine && Boolean(form.is_default),
        updated_by: (await supabase.auth.getUser()).data.user?.id || null,
        updated_at: new Date().toISOString(),
      }

      const result=await supabase.rpc("hl_change_cancellation_policy",{p_property_id:propertyId,p_id:form.id||null,p_payload:{...payload,allow_no_default:needsReplacement&&replacementId===NO_DEFAULT},p_replacement_id:needsReplacement&&replacementId!==NO_DEFAULT?replacementId:null,p_remove:false}).single()
      if (result.error) throw result.error
      setSelectedId(result.data.id);setForm(structuredClone(result.data));setBaseline(structuredClone(result.data));clearDirty()
      notifyPms("Política guardada. Las reservas existentes conservan su copia histórica.")
      await load(result.data.id)
    } catch (err) {
      notifyPms(err?.message || "No se pudo guardar la política.",{tone:"error"});setError(err?.message || "No se pudo guardar la política.")
    } finally {
      setSaving(false)
    }
  }

  async function remove(decision = "") {
    if (!canEdit || !form?.id || saving) return
    if (!decision) {
      if (!await confirmDiscardAsync(formDirty)) return
      if (currentDefault) { setError(""); setPendingLifecycle({kind:"delete"}); return }
      if (!await confirmPms(`¿Eliminar la política ${baseline?.name||form.name}? Dejará de aparecer en nuevas reservas. Las reservas existentes conservarán sus condiciones.`)) return
    } else if (!currentDefault || !validReplacement(replacements,decision)) return
    setSaving(true)
    setError("")
    try {
      const {data,error:deleteError}=await supabase.rpc("hl_change_cancellation_policy",{p_property_id:propertyId,p_id:form.id,p_payload:{allow_no_default:decision===NO_DEFAULT},p_replacement_id:currentDefault&&decision!==NO_DEFAULT?decision||null:null,p_remove:true}).single()
      if(deleteError||!data)throw deleteError||Error("No se confirmó la eliminación.")
      clearDirty();notifyPms("Política eliminada. Se conservó el historial de reservas.")
      setSelectedId("")
      setForm(null)
      await load()
    } catch (err) {
      notifyPms(err?.message || "No se pudo eliminar la política.",{tone:"error"});setError(err?.message || "No se pudo eliminar la política.")
    } finally {
      setSaving(false)
    }
  }

  const ranges = ruleRanges(form?.cancellation_rules || [])
  const ruleError = form ? validateRules(form.cancellation_rules || []) : ""
  if (loading) return <div className={ui.editorPanel}>Cargando políticas de cancelación…</div>

  return (
    <div className={ui.layout}>
      <aside className={ui.sidePanel}>
        <div className={ui.sideHeader}>
          <div><h2>Políticas de reserva</h2></div>
          {canEdit ? <button type="button" className={ui.newButton} disabled={saving} onClick={newPolicy}>+ Nueva</button> : null}
        </div>
        <p className={ui.sideIntro}>{policies.length} {policies.length===1?"política":"políticas"} · {policies.filter(row=>row.active!==false).length} activas</p>
        <div className={ui.policyList}>
          {policies.map(row => (
            <button type="button" key={row.id} disabled={saving} aria-pressed={String(row.id) === String(selectedId)} onClick={() => choose(row)} data-active={row.active!==false} className={`${ui.policyButton} ${String(row.id) === String(selectedId) ? ui.policySelected : ""}`}>
              <span className={ui.policyName}>{row.name}</span>
              <span className={ui.policyMeta}>
                {row.is_default ? <span className={`${ui.chip} ${ui.chipAccent}`}>Predeterminada</span> : null}
                <span className={`${ui.chip} ${row.active ? ui.chipGreen : ""}`}>{row.active ? "Activa" : "Inactiva"}</span>
                <span className={`${ui.chip} ${row.visible_in_booking_engine === false ? ui.chipGold : ""}`}>{row.visible_in_booking_engine === false ? "Sólo PMS" : "Motor público"}</span>
              </span>
            </button>
          ))}
        </div>
        {!canEdit ? <div className={ui.readOnly}>Modo lectura: la edición está protegida para el propietario.</div> : null}
      </aside>

      <section className={ui.editorPanel}>
        {!form ? <div className={ui.empty}>{error||"Elegí una política para verla."}</div> : <>
          <div className={ui.editorHeader}>
            <div><small className={ui.eyebrow}>{form.id?(canEdit?"Política de reserva":"Consulta de política"):"Nueva política"}</small><h2>{form.name||"Sin nombre"}</h2></div>
            <div className={ui.lifecycleControls}><button type="button" role="switch" aria-label="Política activa" aria-checked={form.active!==false} className={ui.stateToggle} data-active={form.active!==false} disabled={!canEdit||saving} onClick={()=>{const active=form.active===false;requestPolicyChange({...form,active,is_default:active?Boolean(currentDefault&&form.visible_in_booking_engine!==false||form.is_default):false},"deactivate")}}><span className={ui.switchTrack} aria-hidden="true"/><b>{form.active!==false?"Activa":"Inactiva"}</b></button><label className={ui.defaultToggle} title="Usar esta política por defecto en el motor."><input type="checkbox" disabled={!canEdit||saving||form.active===false||form.visible_in_booking_engine===false} checked={Boolean(form.is_default)&&form.active!==false&&form.visible_in_booking_engine!==false} onChange={e=>requestPolicyChange({...form,is_default:e.target.checked},"unmark")}/>Predeterminada</label></div>
          </div>

          {error ? <div role="alert" className={`${ui.message} ${ui.error}`}>{error}</div> : null}
          
          <nav className={ui.editorTabs} data-hl-tabs="compact" aria-label="Secciones de la política">{[["general","Datos generales"],["rules","Cancelaciones y penalidades"],["payment","Seña y vigencia"]].map(([id,label])=><button key={id} type="button" aria-pressed={editorTab===id} onClick={()=>setEditorTab(id)}>{label}</button>)}</nav>
          <div className={ui.editorBody}>
          {editorTab==="general"&&<>

          <div className={ui.formGrid}>
            <label className={ui.field}>Nombre visible *<input required disabled={!canEdit} value={form.name || ""} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
            <label className={ui.field}>Código *<input required disabled={!canEdit} value={form.code || ""} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })} /></label>
            <label className={ui.field}>Tipo<select disabled={!canEdit} value={form.policy_type || "custom"} onChange={e => setForm({ ...form, policy_type: e.target.value })}>{Object.entries(TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label className={ui.field}>Moneda<select disabled={!canEdit} value={form.currency || currency} onChange={e => setForm({ ...form, currency: e.target.value })}>{["ARS", "USD", "EUR", "BRL", "CLP", "UYU"].map(v => <option key={v}>{v}</option>)}</select></label>
            <label className={`${ui.field} ${ui.wide}`}>Descripción visible para el huésped<textarea disabled={!canEdit} rows="2" value={form.description || ""} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
          </div>

          <div className={ui.softCard}>
            <label className={ui.toggleRow}>
              <input type="checkbox" disabled={!canEdit||saving} checked={form.visible_in_booking_engine !== false} onChange={e => requestPolicyChange({ ...form, visible_in_booking_engine: e.target.checked, is_default: e.target.checked ? form.is_default : false },"hide")} />
              Visible en motor de reservas
            </label>
            <small>Si la ocultás, seguirá disponible para el equipo dentro del PMS. Las políticas sólo internas no pueden ser predeterminadas del motor.</small>
          </div>

          </>}
          {editorTab==="rules"&&<>
          <div className={ui.rulesSection}>
            <div className={ui.sectionHeader}>
              <div><b>Cancelaciones antes de la llegada</b><small>Elegí el cargo según cuántos días falten para el check-in. Los tramos no se acumulan.</small></div>
              {canEdit ? <button type="button" className={ui.ghostButton} onClick={() => setForm(current => ({ ...current, cancellation_rules: [...(current.cancellation_rules || []), { ...EMPTY_RULE, min_days_before: newThreshold(current.cancellation_rules || []) }] }))}>+ Agregar regla</button> : null}
            </div>
            <div className={ui.rulesList}>
              {ranges.map(rule => (
                <div key={rule.index} className={ui.rangeCard}>
                  <div className={ui.rangeHeading}><span className={ui.rangeMarker}/><b>{rule.label}</b><span className={ui.rangeResult} data-free={rule.charge_type==="none"||Number(rule.value)===0}>{ruleChargeLabel(rule, form.currency || currency)}</span></div>
                  <div className={ui.ruleCard}>
                    <label className={ui.ruleField}>Anticipación mínima (días)<input disabled={!canEdit} type="number" min="0" step="1" aria-label={"Anticipación mínima de la regla "+(rule.index+1)} value={rule.min_days_before ?? 0} onChange={e => updateRule(rule.index, { min_days_before: num(e.target.value) })} /></label>
                    <label className={ui.ruleField}>Penalidad<select disabled={!canEdit} value={rule.charge_type || "none"} onChange={e => updateRule(rule.index, { charge_type: e.target.value, value: e.target.value === "none" ? 0 : rule.value || 0 })}>{Object.entries(CHARGES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
                    <label className={ui.ruleField}>{rule.charge_type==="nights"?"Cantidad de noches":rule.charge_type==="percent"?"Porcentaje (%)":rule.charge_type==="fixed"?"Importe ("+(form.currency||currency)+")":"Valor"}<input disabled={!canEdit || rule.charge_type === "none"} type="number" min="0" max={rule.charge_type==="percent"?100:undefined} step="0.01" value={rule.value || 0} onChange={e => updateRule(rule.index, { value: num(e.target.value) })} /></label>
                    {canEdit && ranges.length > 1 ? <button type="button" className={ui.removeRule} onClick={() => setForm(current => ({ ...current, cancellation_rules: current.cancellation_rules.filter((_, i) => i !== rule.index) }))} aria-label="Eliminar regla">×</button> : <span />}
                  </div>
                </div>
              ))}
              {ranges.length>0&&ranges.at(-1).days>0&&<div className={ui.implicitRange}><b>Menos de {ranges.at(-1).days} {ranges.at(-1).days===1?"día":"días"} antes del check-in</b><span>Sin cargo (no hay regla para este tramo)</span></div>}
              {ruleError&&<small role="alert" className={ui.ruleError}>{ruleError}</small>}
            </div>
            <div className={ui.ruleExplanation}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/></svg><span>El día del check-in equivale a 0 días. Por ejemplo, con un límite de 3 días, la primera regla se aplica con 3 o más días de anticipación y la segunda con 0, 1 o 2 días.</span></div>
          </div>

          <h3 className={ui.blockTitle}>Penalidades especiales</h3><div className={ui.chargeGrid}>
            <ChargeEditor title="Penalidad por No Show" icon="⊘" value={form.no_show_rule} onChange={value => setForm({ ...form, no_show_rule: value })} currency={form.currency} disabled={!canEdit} />
            <ChargeEditor title="Checkout anticipado" icon="↪" value={form.early_checkout_rule} onChange={value => setForm({ ...form, early_checkout_rule: value })} currency={form.currency} disabled={!canEdit} />
          </div>

          </>}
          {editorTab==="payment"&&<>
          <h3 className={ui.blockTitle}>Seña y vigencia</h3><div className={ui.prepayCard}>
            <div className={ui.prepayInline}>
              <label className={ui.toggleRow}>
                <input type="checkbox" disabled={!canEdit} checked={Boolean(form.prepayment_required)} onChange={e => setForm({ ...form, prepayment_required: e.target.checked })} />
                Requiere pago anticipado / seña
              </label>
            </div>
            {form.prepayment_required ? <label className={ui.prepayField}>Porcentaje anticipado<input disabled={!canEdit} type="number" min="0" max="100" value={form.prepayment_percent || 0} onChange={e => setForm({ ...form, prepayment_percent: Math.min(100, num(e.target.value)) })} /></label> : null}
            
          </div>

          </>}
          </div>
          {canEdit ? <div className={ui.actions+" hl-save-footer"}><small className={ui.saveHint}>{dirty?"Cambios sin guardar. Se aplican a nuevas reservas.":"Los cambios se aplican a nuevas reservas."}</small>
            {form.id ? <button type="button" className={ui.deleteButton} onClick={()=>remove()} disabled={saving} title="Eliminar esta política"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 14H7L6 7m4 4v6m4-6v6"/></svg> Eliminar</button> : null}
            <SaveChanges className={ui.saveButton} dirty={formDirty} busy={saving} onClick={save} disabled={!replacementReady||Boolean(ruleError)||!String(form.name||"").trim()||!String(form.code||"").trim()} label="Guardar política"/>
          </div> : null}
        </>}
      </section>
      {pendingLifecycle && <DefaultPolicyDialog pending={pendingLifecycle} options={replacements} onConfirm={confirmLifecycle} onCancel={()=>{setPendingLifecycle(null);setError("")}} saving={saving} error={error}/>}
    </div>
  )
}
