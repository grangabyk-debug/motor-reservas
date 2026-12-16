"use client"
import{notifyPms}from"../../core/pmsFeedback.mjs"
import{SaveChanges,usePendingChanges,confirmDiscard,confirmLeave}from"../../core/SaveChanges"

import{useEffect,useMemo,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import ReservationPaymentPanel from"./ReservationPaymentPanel"
import CashClosureReport from"./CashClosureReport"
import{buildCashClosureReport,cashDual,cashFmt,cashMoney}from"./cashClosureReport"
import{parseCashSessionMeta,serializeCashSessionMeta,suggestedCashShift}from"./cashSessionMeta"
import s from"./cashActions.module.css"
import CashHistory from"./CashHistory"
import CashDrawerManager from"./CashDrawerManager"
import useCashOpeningDrawer from"./useCashOpeningDrawer"
export default function DailyCashActionsMultiCurrency({propertyId,session,openSessions=[],concurrentEnabled=false,selectedDrawerId="",drawers=[],canManage=false,physicalMode=false,ledgerReady=true,expectedArs=0,expectedUsd=0,focusReservationId,focusFolioId,onFocusHandled,onChanged}){
  const[paymentOpen,setPaymentOpen]=useState(false)
  const[paymentReservationId,setPaymentReservationId]=useState(null),[paymentFolioId,setPaymentFolioId]=useState(null)
  const[mode,setMode]=useState(null),[saving,setSaving]=useState(false),[error,setError]=useState("")
  const[openingArs,setOpeningArs]=useState("0"),[openingUsd,setOpeningUsd]=useState("0")
  const[openingName,setOpeningName]=useState(""),[openingNote,setOpeningNote]=useState(""),[openingShift,setOpeningShift]=useState(()=>suggestedCashShift())
  const[countedArs,setCountedArs]=useState(""),[countedUsd,setCountedUsd]=useState(""),[note,setNote]=useState("")
  const[handoverNote,setHandoverNote]=useState(""),[handoverPending,setHandoverPending]=useState("")
  const[report,setReport]=useState(null)
  const{drawerId,setDrawerId,previousTurn}=useCashOpeningDrawer({mode,propertyId,drawers,selectedDrawerId,setOpeningArs,setOpeningUsd,setError})
  const[cashOnlyMovement,setCashOnlyMovement]=useState(false)
  const[form,setForm]=useState({kind:"expense",other_direction:"expense",method:"Efectivo",amount:"",currency:"ARS",concept:"",reference:""})
  const savedHandover=parseCashSessionMeta(session?.notes),handoverDirty=mode==="handover"&&(handoverNote.trim()!==(savedHandover.handoverNote||"").trim()||handoverPending.trim()!==(savedHandover.handoverPending||[]).join("\n").trim());usePendingChanges("dailycash",handoverDirty);const closeMode=()=>{if(!saving&&confirmDiscard(handoverDirty))setMode(null)};
  const differenceArs=Number(countedArs||0)-Number(expectedArs||0)
  const differenceUsd=Number(countedUsd||0)-Number(expectedUsd||0)

  useEffect(()=>{
    if(!focusReservationId)return
    setPaymentReservationId(Number(focusReservationId));setPaymentFolioId(focusFolioId||null);setPaymentOpen(true);onFocusHandled?.()
  },[focusReservationId,focusFolioId,onFocusHandled])
  useEffect(()=>{
    if(mode!=="open")return
    let cancelled=false
    setOpeningShift(suggestedCashShift());setOpeningNote("")
    ;(async()=>{
      const{data}=await supabase.auth.getUser()
      if(cancelled)return
      const user=data?.user
      const name=user?.user_metadata?.full_name||user?.user_metadata?.name||String(user?.email||"").split("@")[0]||""
      setOpeningName(name)

    })()
    return()=>{cancelled=true}
  },[mode,propertyId])
  useEffect(()=>{if(!session){setCountedArs("");setCountedUsd("");setNote("");setHandoverNote("");setHandoverPending("")}},[session?.id])

  async function currentUser(){
    const{data,error:userError}=await supabase.auth.getUser()
    if(userError)throw userError
    if(!data?.user)throw new Error("No se pudo identificar al usuario actual.")
    return data.user
  }
  function finish(){setMode(null);setError("");onChanged?.()}
  function loadHandover(){
    const meta=parseCashSessionMeta(session?.notes)
    setHandoverNote(meta.handoverNote||"")
    setHandoverPending((meta.handoverPending||[]).join("\n"))
    return meta
  }
  function openHandover(){
    if(!session){setError("");setMode("open");return}
    loadHandover();setError("");setMode("handover")
  }
  function openClose(){
    if(!session){setError("");setMode("open");return}
    const meta=loadHandover()
    setCountedArs("");setCountedUsd("");setNote(meta.closeNote||"")
    setError("");setMode("close")
  }
  async function saveHandover(){
    if(saving||!handoverDirty)return;
    setSaving(true);setError("")
    try{
      if(!session)throw new Error("No hay una caja abierta.")
      const meta=parseCashSessionMeta(session.notes)
      const notes=serializeCashSessionMeta({openerName:meta.openerName,shift:meta.shift,openNote:meta.openNote,closeNote:meta.closeNote,handoverNote:handoverNote.trim(),handoverPending})
      const{error:updateError}=await supabase.from("hotel_cash_sessions").update({notes}).eq("id",session.id).eq("property_id",propertyId).eq("status","open").select("id").single()
      if(updateError)throw updateError
      setMode(null);onChanged?.()
      window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail:{title:"Libro de novedades actualizado",message:"Los cambios quedaron guardados para este turno."}}))
    }catch(err){notifyPms(err?.message||"No se pudo guardar el libro de novedades.",{tone:"error"});setError(err?.message||"No se pudo guardar el libro de novedades.")}finally{setSaving(false)}
  }
  async function openSession(){
    if(!ledgerReady||(!concurrentEnabled&&openSessions.length>0))return
    setSaving(true);setError("")
    try{
      const ars=Number(openingArs||0),usd=Number(openingUsd||0),openerName=openingName.trim()
      if(!openerName)throw new Error("Ingresá el nombre de la persona que abre la caja.")
      if(!openingShift)throw new Error("Seleccioná el turno.")
      if(!Number.isFinite(ars)||ars<0||!Number.isFinite(usd)||usd<0)throw new Error("Ingresá montos iniciales válidos.")
      if(openSessions.some(x=>x.drawer_id===drawerId||!x.drawer_id))throw new Error("Esta caja ya tiene un turno abierto o hay un turno histórico sin cerrar.")
      if(!drawers.some(d=>d.id===drawerId&&d.active))throw new Error("Seleccioná una caja activa.")
      const user=await currentUser()
      const notes=serializeCashSessionMeta({openerName,shift:openingShift,openNote:openingNote,closeNote:"",handoverNote:"",handoverPending:[]})
      const{error:insertError}=await supabase.from("hotel_cash_sessions").insert({property_id:propertyId,drawer_id:drawerId,opened_by:user.id,closed_by:null,opened_at:new Date().toISOString(),closed_at:null,opening_amount:ars,opening_amount_usd:usd,closing_amount:null,closing_amount_usd:null,expected_amount:null,expected_amount_usd:null,status:"open",notes})
      if(insertError)throw insertError
      setOpeningArs("0");setOpeningUsd("0");setOpeningName("");setOpeningShift(suggestedCashShift());notifyPms("Caja abierta.");setMode(null);setError("");onChanged?.(drawerId)
    }catch(err){notifyPms(err?.message||"No se pudo abrir la caja.",{tone:"error"});setError(err?.message||"No se pudo abrir la caja.")}finally{setSaving(false)}
  }
  function openMovement(kind=null){setError("");setCashOnlyMovement(Boolean(kind));setForm(v=>({...v,kind:kind||"expense",method:kind?"Efectivo":v.method,amount:"",concept:"",reference:""}));setMode("movement")}
  async function addMovement(){
    if(!ledgerReady)return
    setSaving(true);setError("")
    try{
      if(!session)throw new Error("Abrí una caja antes de registrar movimientos.")
      const amount=Number(form.amount||0)
      if(!Number.isFinite(amount)||amount<=0)throw new Error("Ingresá un importe válido.")
      if(form.reference.trim().toLowerCase().startsWith("pago:"))throw new Error("Esa referencia está reservada para cobros de reservas.")
      if(!form.concept.trim())throw new Error("Ingresá el concepto del movimiento.")
      const movementType=form.kind==="income"?"income":form.kind==="refund"?"refund":form.kind==="other"?form.other_direction:"expense"
      const user=await currentUser()
      const{error:insertError}=await supabase.from("hotel_cash_movements").insert({property_id:propertyId,session_id:session.id,reservation_id:null,movement_type:movementType,method:form.method,amount,currency:form.currency,concept:form.concept.trim(),reference:form.reference.trim()||null,created_by:user.id})
      if(insertError)throw insertError
      setForm(current=>({...current,amount:"",concept:"",reference:""}));notifyPms("Movimiento de caja registrado.");finish()
    }catch(err){notifyPms(err?.message||"No se pudo registrar el movimiento.",{tone:"error"});setError(err?.message||"No se pudo registrar el movimiento.")}finally{setSaving(false)}
  }
  async function showReport(closedSession){
    setSaving(true);setError("")
    try{setReport(await buildCashClosureReport(propertyId,closedSession));setMode("report")}
    catch(err){setError(err?.message||"No se pudo reconstruir el cierre.")}
    finally{setSaving(false)}
  }
  async function closeSession(){
    if(!ledgerReady){setError("No se pudo verificar el efectivo esperado. Actualizá la caja antes de cerrar.");return}
    setSaving(true);setError("")
    let closed=false
    try{
      if(!session)throw new Error("No hay una caja abierta.")
      if(countedArs===""||countedUsd===""||!Number.isFinite(Number(countedArs))||!Number.isFinite(Number(countedUsd))||Number(countedArs)<0||Number(countedUsd)<0)throw new Error("Contá el efectivo en ARS y USD. Si no hay dólares, ingresá 0.")
      if((Math.abs(differenceArs)>=.0099||Math.abs(differenceUsd)>=.0099)&&!note.trim())throw new Error("Explicá la diferencia de caja antes de cerrar.")
      const user=await currentUser(),ars=Number(countedArs),usd=Number(countedUsd),closedAt=new Date().toISOString()
      const meta=parseCashSessionMeta(session.notes)
      const notes=serializeCashSessionMeta({openerName:meta.openerName,shift:meta.shift,openNote:meta.openNote,closeNote:note.trim(),handoverNote:handoverNote.trim(),handoverPending})
      const{data:written,error:updateError}=await supabase.from("hotel_cash_sessions").update({closed_by:user.id,closed_at:closedAt,closing_amount:ars,closing_amount_usd:usd,expected_amount:Number(expectedArs||0),expected_amount_usd:Number(expectedUsd||0),status:"closed",notes}).eq("id",session.id).eq("property_id",propertyId).eq("status","open").select("*").single()
      if(updateError){onChanged?.();throw updateError}
      closed=true
      const snapshot=written
      setCountedArs("");setCountedUsd("");setNote("");setHandoverNote("");setHandoverPending("");onChanged?.()
      window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail:{title:"Caja cerrada",message:"El cierre y el libro de novedades quedaron guardados."}}))
      try{setReport(await buildCashClosureReport(propertyId,snapshot,user));setMode("report")}
      catch(err){setMode("history");setError(`La caja se cerró correctamente, pero no se pudo armar el comprobante ahora. Podés reabrirlo desde Cierres. ${err?.message||""}`)}
    }catch(err){if(!closed)setError(err?.message||"No se pudo cerrar la caja.")}
    finally{setSaving(false)}
  }

  const hasDifference=Math.abs(differenceArs)>=.0099||Math.abs(differenceUsd)>=.0099
  const closeReady=ledgerReady&&countedArs!==""&&countedUsd!==""&&Number.isFinite(Number(countedArs))&&Number.isFinite(Number(countedUsd))&&Number(countedArs)>=0&&Number(countedUsd)>=0&&(!hasDifference||Boolean(note.trim()))
  const title=mode==="drawers"?"Administrar cajas":mode==="open"?"Abrir caja":mode==="movement"?"Registrar movimiento":mode==="handover"?"Libro de novedades":mode==="history"?"Cierres de caja":mode==="report"?"Cierre de caja":"Arqueo y cierre de caja"
  const subtitle=mode==="drawers"?"Cajas físicas de la propiedad.":mode==="report"?"Documento final del turno con caja, movimientos y libro de novedades.":mode==="history"?"Reabrí un cierre para consultar la caja y el pase de turno.":mode==="handover"?"Escribí, corregí o borrá novedades durante el turno. Se usará la versión vigente al cerrar caja.":mode==="close"?"Contá el efectivo y revisá el pase de turno antes de cerrar.":mode==="movement"?"Ingresos y egresos manuales quedan vinculados al turno abierto.":"Identificá quién abre la caja, el turno y el efectivo inicial."

  return<>
    <div className={s.actions}>
      <button type="button" className={s.action} disabled={!ledgerReady} onClick={()=>{setPaymentReservationId(null);setPaymentFolioId(null);setPaymentOpen(true)}}>＋ Cobrar reserva</button>
      {session&&physicalMode?<><button type="button" className={s.action} disabled={!ledgerReady} onClick={()=>openMovement("income")}>＋ Añadir efectivo</button><button type="button" className={s.action} disabled={!ledgerReady} onClick={()=>openMovement("expense")}>− Retirar efectivo</button></>:session?<button type="button" className={s.action} disabled={!ledgerReady} onClick={()=>openMovement()}>＋ Movimiento</button>:null}
      {session?<button type="button" className={s.action} onClick={openHandover}>Libro de novedades</button>:null}
      <button type="button" className={s.action} onClick={()=>{setError("");setMode("history")}}>Cierres</button>
      <button type="button" className={s.action} disabled={!ledgerReady} onClick={()=>{setError("");setMode("drawers")}}>{canManage?"Administrar cajas":"Ver cajas"}</button>
      <button type="button" className={`${s.primary} ${s.shiftPrimary}`} data-cash-state={session?"open":"closed"} disabled={!ledgerReady||(!session&&!concurrentEnabled&&openSessions.length>0)} onClick={openClose} aria-label={session?"Arqueo y cierre":"Abrir caja"}><svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/>{session?<path d="M8 10V7a4 4 0 0 1 8 0v3"/>:<path d="M8 10V7a4 4 0 0 1 7.7-1.5"/>}<path d="M12 14v3"/></svg><span className={s.shiftPrimaryText}><strong>{session?"Arqueo y cierre":"Abrir caja"}</strong><span>{session?(Date.now()-Date.parse(session.opened_at)>=12*3600000?"Turno pendiente de cierre":"Turno abierto"):"Iniciar turno"}</span></span><svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg></button>
    </div>
    {paymentOpen?<ReservationPaymentPanel propertyId={propertyId} reservationId={paymentReservationId} initialFolioId={paymentFolioId} session={session} onClose={()=>{setPaymentOpen(false);setPaymentReservationId(null);setPaymentFolioId(null)}} onSaved={()=>{setPaymentOpen(false);setPaymentReservationId(null);setPaymentFolioId(null);onChanged?.()}}/>:null}
    {mode?<div className={s.overlay} role="dialog" aria-modal="true" aria-label={title}><section className={`${s.panel} ${mode==="report"?s.panelWide:""}`}>
      <header className={s.panelHeader}><div><small>CAJA DIARIA · TURNO MULTIMONEDA</small><h2>{title}</h2><p>{subtitle}</p></div><button type="button" className={s.close} onClick={()=>{setMode(null);setError("")}}>×</button></header>
      <div className={s.body}>
        {error?<div className={s.alert}>{error}</div>:null}
        {!ledgerReady&&["open","close","movement"].includes(mode)&&<p role="alert" className={s.alert}>Los saldos no están verificados. Esperá a que finalice la actualización o cerrá el diálogo y volvé a actualizar.</p>}
        {mode==="drawers"?<CashDrawerManager propertyId={propertyId} drawers={drawers} openSessions={openSessions} concurrentEnabled={concurrentEnabled} canManage={canManage} onChanged={onChanged}/>:mode==="open"?<>
          <label className={s.field}><span>Caja física</span><select value={drawerId} onChange={e=>setDrawerId(e.target.value)}>{drawers.filter(d=>d.active).map(d=><option key={d.id} value={d.id} disabled={openSessions.some(x=>x.drawer_id===d.id||!x.drawer_id)}>{d.name}{openSessions.some(x=>x.drawer_id===d.id)?" · abierta":""}</option>)}</select></label><p className={s.hint}>Contá el fondo que realmente recibís. No se agrega al ingreso del día.</p>{previousTurn?<div style={{padding:12,marginBottom:12,border:"1px solid var(--line)",borderRadius:10}}><b>Último cierre · {cashFmt(previousTurn.closed_at)}</b><p className={s.hint}>Efectivo contado: {cashDual(previousTurn.closing_amount,previousTurn.closing_amount_usd)}. Usalo solo si ese dinero quedó físicamente en caja.</p><button type="button" className={s.secondary} onClick={()=>{setOpeningArs(String(previousTurn.closing_amount||0));setOpeningUsd(String(previousTurn.closing_amount_usd||0))}}>Usar fondo del cierre anterior</button>{parseCashSessionMeta(previousTurn.notes).handoverNote?<p className={s.hint}>{parseCashSessionMeta(previousTurn.notes).handoverNote}</p>:null}{parseCashSessionMeta(previousTurn.notes).handoverPending.length?<div className={s.hint}><b>Pendientes del turno anterior</b><ul>{parseCashSessionMeta(previousTurn.notes).handoverPending.map((item,index)=><li key={index}>{item}</li>)}</ul></div>:null}</div>:null}
          <div className={s.formGrid}>
            <label className={s.field}><span>Nombre de quien abre</span><input value={openingName} maxLength={120} onChange={event=>setOpeningName(event.target.value)} placeholder="Ej. Gabriel" autoFocus/></label>
            <label className={s.field}><span>Turno</span><select value={openingShift} onChange={event=>setOpeningShift(event.target.value)}><option>Mañana</option><option>Tarde</option><option>Noche</option></select></label>
            <label className={s.field}><span>Efectivo inicial ARS</span><input type="number" min="0" step="0.01" value={openingArs} onChange={event=>setOpeningArs(event.target.value)}/></label>
            <label className={s.field}><span>Efectivo inicial USD</span><input type="number" min="0" step="0.01" value={openingUsd} onChange={event=>setOpeningUsd(event.target.value)}/></label><label className={`${s.field} ${s.fieldFull}`}><span>Nota de apertura · opcional</span><textarea value={openingNote} maxLength={1000} onChange={event=>setOpeningNote(event.target.value)} placeholder="Aclaraciones sobre el fondo inicial"/></label>
          </div>
          <div className={s.footer}><button type="button" className={s.secondary} onClick={()=>setMode(null)}>Cancelar</button><button type="button" className={s.save} disabled={saving||!ledgerReady||!drawerId} onClick={openSession}>{saving?"Abriendo…":"Abrir caja"}</button></div>
        </>:mode==="movement"?<>
          <div className={s.formGrid}>
            <label className={s.field}><span>Tipo</span><select disabled={cashOnlyMovement} value={form.kind} onChange={event=>setForm(current=>({...current,kind:event.target.value}))}><option value="income">Ingreso</option><option value="expense">Egreso</option><option value="spending">Gasto</option><option value="refund">Devolución</option><option value="other">Otro</option></select></label>
            {form.kind==="other"?<label className={s.field}><span>Impacta como</span><select value={form.other_direction} onChange={event=>setForm(current=>({...current,other_direction:event.target.value}))}><option value="income">Ingreso</option><option value="expense">Egreso</option></select></label>:null}
            <label className={s.field}><span>Medio</span><select disabled={cashOnlyMovement} value={form.method} onChange={event=>setForm(current=>({...current,method:event.target.value}))}><option>Efectivo</option><option>Transferencia</option><option>Mercado Pago</option><option>Tarjeta</option><option>Otro</option></select></label>
            <label className={s.field}><span>Importe</span><input type="number" min="0.01" step="0.01" value={form.amount} onChange={event=>setForm(current=>({...current,amount:event.target.value}))}/></label>
            <label className={s.field}><span>Moneda</span><select value={form.currency} onChange={event=>setForm(current=>({...current,currency:event.target.value}))}><option>ARS</option><option>USD</option></select></label>
            <label className={`${s.field} ${s.fieldFull}`}><span>Concepto</span><input value={form.concept} onChange={event=>setForm(current=>({...current,concept:event.target.value}))} placeholder="Ej. compra de insumos, retiro, proveedor…"/></label>
            <label className={`${s.field} ${s.fieldFull}`}><span>Referencia</span><input value={form.reference} onChange={event=>setForm(current=>({...current,reference:event.target.value}))} placeholder="Opcional"/></label>
          </div>
          <div className={s.footer}><button type="button" className={s.secondary} onClick={()=>setMode(null)}>Cancelar</button><button type="button" className={s.save} disabled={saving||!ledgerReady} onClick={addMovement}>{saving?"Registrando…":"Registrar movimiento"}</button></div>
        </>:mode==="handover"?<>
          <div style={{padding:12,border:"1px solid color-mix(in srgb,var(--accent) 18%,var(--line))",borderRadius:13,background:"color-mix(in srgb,var(--accent) 4%,var(--panelSolid))"}}>
            <div className={s.formGrid}>
              <label className={`${s.field} ${s.fieldFull}`}><span>Novedades del turno</span><textarea maxLength={3000} value={handoverNote} onChange={event=>setHandoverNote(event.target.value)} placeholder="Ej. Hab. 204 pidió late checkout. Reserva 483 espera confirmación de transferencia…" autoFocus/></label>
              <label className={`${s.field} ${s.fieldFull}`}><span>Pendientes para el próximo turno · uno por línea</span><textarea maxLength={3000} value={handoverPending} onChange={event=>setHandoverPending(event.target.value)} placeholder={"Cobrar saldo Hab. 204\nConfirmar reparación Hab. 108\nPreparar early breakfast Hab. 305"}/></label>
            </div>
          </div>
          <div className={s.footer}><button type="button" className={s.secondary} onClick={closeMode}>Cancelar</button><SaveChanges className={s.save} dirty={handoverDirty} busy={saving} onClick={saveHandover} label="Guardar novedades"/></div>
        </>:mode==="close"?<>
          <div className={s.reconcile}>
            <div className={s.reconcileRow}><span>Efectivo esperado ARS</span><b>{cashMoney(expectedArs,"ARS")}</b></div>
            <label className={s.field}><span>Efectivo contado ARS</span><input type="number" min="0" step="0.01" value={countedArs} onChange={event=>setCountedArs(event.target.value)} autoFocus/></label>
            <div className={s.reconcileRow}><span>Diferencia ARS</span><b className={Math.abs(differenceArs)<.01?s.good:s.bad}>{countedArs===""?"—":cashMoney(differenceArs,"ARS")}</b></div>
            <div className={s.reconcileRow}><span>Efectivo esperado USD</span><b>{cashMoney(expectedUsd,"USD")}</b></div>
            <label className={s.field}><span>Efectivo contado USD</span><input type="number" min="0" step="0.01" value={countedUsd} onChange={event=>setCountedUsd(event.target.value)} placeholder="0"/></label>
            <div className={s.reconcileRow}><span>Diferencia USD</span><b className={Math.abs(differenceUsd)<.01?s.good:s.bad}>{countedUsd===""?"—":cashMoney(differenceUsd,"USD")}</b></div>
          </div>
          <div style={{margin:"4px 0 14px",padding:12,border:"1px solid color-mix(in srgb,var(--accent) 18%,var(--line))",borderRadius:13,background:"color-mix(in srgb,var(--accent) 4%,var(--panelSolid))"}}>
            <div style={{marginBottom:10}}><b style={{display:"block",fontSize:12}}>Libro de novedades</b></div>
            <div className={s.formGrid}>
              <label className={`${s.field} ${s.fieldFull}`}><span>Novedades del turno</span><textarea maxLength={3000} value={handoverNote} onChange={event=>setHandoverNote(event.target.value)} placeholder="Ej. Hab. 204 pidió late checkout. Reserva 483 espera confirmación de transferencia…"/></label>
              <label className={`${s.field} ${s.fieldFull}`}><span>Pendientes para el próximo turno · uno por línea</span><textarea maxLength={3000} value={handoverPending} onChange={event=>setHandoverPending(event.target.value)} placeholder={"Cobrar saldo Hab. 204\nConfirmar reparación Hab. 108\nPreparar early breakfast Hab. 305"}/></label>
            </div>
          </div>
          <label className={`${s.field} ${s.fieldFull}`}><span>Nota de caja · {hasDifference&&countedArs!==""&&countedUsd!==""?"obligatoria por diferencia":"opcional"}</span><textarea maxLength={1000} value={note} onChange={event=>setNote(event.target.value)} placeholder="Diferencias justificadas, comprobantes pendientes o aclaraciones financieras…"/></label>
          <p className={s.hint} style={{marginTop:10}}>La versión que ves acá se adjunta al cierre, PDF y email.</p>
          <div className={s.footer}><button type="button" className={s.secondary} onClick={()=>setMode(null)}>Cancelar</button><button type="button" className={s.danger} disabled={saving||!closeReady} onClick={closeSession}>{saving?"Cerrando…":"Cerrar caja y guardar pase"}</button></div>
        </>:mode==="history"?<CashHistory propertyId={propertyId} drawers={drawers} saving={saving} onViewReport={showReport}/>:mode==="report"&&report?<CashClosureReport propertyId={propertyId} report={report} onBack={()=>setMode("history")} onClose={()=>setMode(null)} onError={setError}/>:null}
      </div>
    </section></div>:null}
  </>
}