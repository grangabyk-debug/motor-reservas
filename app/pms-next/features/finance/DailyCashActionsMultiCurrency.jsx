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
import{cashSessionDifference,filterCashSessions}from"./financePresentationModel.mjs"
import{downloadXlsx}from"../reports/reportDocumentExport"
const localDay=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`
function defaultHistory(){const now=new Date(),yesterday=new Date(now);yesterday.setDate(yesterday.getDate()-1);return{from:localDay(yesterday),to:localDay(now),user:"all",difference:"all",query:""}}
function historyBounds(filter){const from=new Date(filter.from+"T00:00:00"),to=new Date(filter.to+"T00:00:00");if(!Number.isFinite(+from)||!Number.isFinite(+to)||from>to||+to-+from>366*86400000)throw Error("Seleccioná un rango válido de hasta un año.");to.setDate(to.getDate()+1);return[from.toISOString(),to.toISOString()]}

export default function DailyCashActionsMultiCurrency({propertyId,session,physicalMode=false,ledgerReady=true,expectedArs=0,expectedUsd=0,focusReservationId,focusFolioId,onFocusHandled,onChanged}){
  const[paymentOpen,setPaymentOpen]=useState(false)
  const[paymentReservationId,setPaymentReservationId]=useState(null),[paymentFolioId,setPaymentFolioId]=useState(null)
  const[mode,setMode]=useState(null),[saving,setSaving]=useState(false),[error,setError]=useState("")
  const[openingArs,setOpeningArs]=useState("0"),[openingUsd,setOpeningUsd]=useState("0")
  const[openingName,setOpeningName]=useState(""),[openingShift,setOpeningShift]=useState(()=>suggestedCashShift())
  const[countedArs,setCountedArs]=useState(""),[countedUsd,setCountedUsd]=useState(""),[note,setNote]=useState("")
  const[handoverNote,setHandoverNote]=useState(""),[handoverPending,setHandoverPending]=useState("")
  const[history,setHistory]=useState([]),[report,setReport]=useState(null),[previousTurn,setPreviousTurn]=useState(null)
  const[historyFilter,setHistoryFilter]=useState(defaultHistory),[historyDraft,setHistoryDraft]=useState(defaultHistory),[historyLoading,setHistoryLoading]=useState(false),[historyError,setHistoryError]=useState(""),[historyProfiles,setHistoryProfiles]=useState(new Map()),[cashOnlyMovement,setCashOnlyMovement]=useState(false)
  const[form,setForm]=useState({kind:"expense",other_direction:"expense",method:"Efectivo",amount:"",currency:"ARS",concept:"",reference:""})
  const savedHandover=parseCashSessionMeta(session?.notes),handoverDirty=mode==="handover"&&(handoverNote.trim()!==(savedHandover.handoverNote||"").trim()||handoverPending.trim()!==(savedHandover.handoverPending||[]).join("\n").trim());usePendingChanges("dailycash",handoverDirty);const closeMode=()=>{if(!saving&&confirmDiscard(handoverDirty))setMode(null)};
  const differenceArs=Number(countedArs||0)-Number(expectedArs||0)
  const differenceUsd=Number(countedUsd||0)-Number(expectedUsd||0)

  useEffect(()=>{
    if(!focusReservationId)return
    setPaymentReservationId(Number(focusReservationId));setPaymentFolioId(focusFolioId||null);setPaymentOpen(true);onFocusHandled?.()
  },[focusReservationId,focusFolioId,onFocusHandled])
  useEffect(()=>{
    if(mode!=="history"||!propertyId)return
    let cancelled=false
    setHistoryLoading(true);setHistoryError("");setHistory([]);setHistoryProfiles(new Map())
    ;(async()=>{try{
      const[from,to]=historyBounds(historyFilter),rows=[]
      for(let offset=0;;offset+=500){const result=await supabase.from("hotel_cash_sessions").select("id,opened_by,closed_by,opened_at,closed_at,opening_amount,opening_amount_usd,closing_amount,closing_amount_usd,expected_amount,expected_amount_usd,status,notes").eq("property_id",propertyId).eq("status","closed").gte("closed_at",from).lt("closed_at",to).order("closed_at",{ascending:false}).order("id",{ascending:true}).range(offset,offset+499);if(result.error)throw result.error;if(cancelled)return;rows.push(...(result.data||[]));if(rows.length>2000)throw Error("Hay más de 2000 cierres. Reducí el período para consultar o exportar todos.");if((result.data||[]).length<500)break}
      const ids=[...new Set(rows.flatMap(row=>[row.opened_by,row.closed_by]).filter(Boolean))]
      const profiles=[]
      for(let i=0;i<ids.length;i+=100){const result=await supabase.from("profiles").select("id,full_name").in("id",ids.slice(i,i+100));if(result.error)throw result.error;if(cancelled)return;profiles.push(...(result.data||[]))}
      if(!cancelled){setHistory(rows);setHistoryProfiles(new Map(profiles.map(p=>[p.id,p.full_name])))}
    }catch(err){if(!cancelled)setHistoryError(err?.message||"No se pudieron cargar los cierres.")}finally{if(!cancelled)setHistoryLoading(false)}})()
    return()=>{cancelled=true}
  },[mode,propertyId,historyFilter.from,historyFilter.to])
  useEffect(()=>{
    if(mode!=="open")return
    let cancelled=false
    setOpeningShift(suggestedCashShift());setPreviousTurn(null)
    ;(async()=>{
      const{data}=await supabase.auth.getUser()
      if(cancelled)return
      const user=data?.user
      const name=user?.user_metadata?.full_name||user?.user_metadata?.name||String(user?.email||"").split("@")[0]||""
      setOpeningName(name)
      const last=await supabase.from("hotel_cash_sessions").select("id,closed_at,closing_amount,closing_amount_usd,notes").eq("property_id",propertyId).eq("status","closed").order("closed_at",{ascending:false}).limit(1).maybeSingle()
      if(!cancelled&&!last.error)setPreviousTurn(last.data||null)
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
      const notes=serializeCashSessionMeta({openerName:meta.openerName,shift:meta.shift,closeNote:meta.closeNote,handoverNote:handoverNote.trim(),handoverPending})
      const{error:updateError}=await supabase.from("hotel_cash_sessions").update({notes}).eq("id",session.id).eq("property_id",propertyId).eq("status","open").select("id").single()
      if(updateError)throw updateError
      setMode(null);onChanged?.()
      window.dispatchEvent(new CustomEvent("hl:pms-toast",{detail:{title:"Libro de novedades actualizado",message:"Los cambios quedaron guardados para este turno."}}))
    }catch(err){notifyPms(err?.message||"No se pudo guardar el libro de novedades.",{tone:"error"});setError(err?.message||"No se pudo guardar el libro de novedades.")}finally{setSaving(false)}
  }
  async function openSession(){
    setSaving(true);setError("")
    try{
      const ars=Number(openingArs||0),usd=Number(openingUsd||0),openerName=openingName.trim()
      if(!openerName)throw new Error("Ingresá el nombre de la persona que abre la caja.")
      if(!openingShift)throw new Error("Seleccioná el turno.")
      if(!Number.isFinite(ars)||ars<0||!Number.isFinite(usd)||usd<0)throw new Error("Ingresá montos iniciales válidos.")
      const user=await currentUser()
      const notes=serializeCashSessionMeta({openerName,shift:openingShift,closeNote:"",handoverNote:"",handoverPending:[]})
      const{error:insertError}=await supabase.from("hotel_cash_sessions").insert({property_id:propertyId,opened_by:user.id,closed_by:null,opened_at:new Date().toISOString(),closed_at:null,opening_amount:ars,opening_amount_usd:usd,closing_amount:null,closing_amount_usd:null,expected_amount:null,expected_amount_usd:null,status:"open",notes})
      if(insertError)throw insertError
      setOpeningArs("0");setOpeningUsd("0");setOpeningName("");setOpeningShift(suggestedCashShift());notifyPms("Caja abierta.");finish()
    }catch(err){notifyPms(err?.message||"No se pudo abrir la caja.",{tone:"error"});setError(err?.message||"No se pudo abrir la caja.")}finally{setSaving(false)}
  }
  function openMovement(kind=null){setError("");setCashOnlyMovement(Boolean(kind));setForm(v=>({...v,kind:kind||"expense",method:kind?"Efectivo":v.method,amount:"",concept:"",reference:""}));setMode("movement")}
  async function addMovement(){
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
      const notes=serializeCashSessionMeta({openerName:meta.openerName,shift:meta.shift,closeNote:note.trim(),handoverNote:handoverNote.trim(),handoverPending})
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

  const recent=useMemo(()=>filterCashSessions(history,historyFilter).map(row=>{const meta=parseCashSessionMeta(row.notes),diff=cashSessionDifference(row);return{...row,meta,diffArs:diff?.ARS,diffUsd:diff?.USD}}),[history,historyFilter])
  const historyUsers=[...new Set(history.map(r=>r.opened_by).filter(Boolean))]
  const updateHistory=(key,value)=>setHistoryDraft(v=>({...v,[key]:value}))
  const exportHistory=()=>{const cols=[["id","ID del cierre"],["opened","Apertura"],["closed","Cierre"],["user","Usuario autenticado"],["shift","Turno"],["initialArs","Inicial ARS"],["initialUsd","Inicial USD"],["expectedArs","Esperado ARS"],["expectedUsd","Esperado USD"],["countedArs","Contado ARS"],["countedUsd","Contado USD"],["diffArs","Diferencia ARS"],["diffUsd","Diferencia USD"],["closeNote","Nota de cierre"]];const num=v=>v==null?null:Number(v);downloadXlsx({fileName:"cierres-de-caja.xlsx",title:"Informe de caja",subtitle:"Cierres guardados · período por fecha de cierre",day:historyFilter.from+" a "+historyFilter.to,propertyName:"",columns:cols.map(([key,label])=>({key,label})),rows:recent.map(r=>({id:r.id,opened:cashFmt(r.opened_at),closed:cashFmt(r.closed_at),user:historyProfiles.get(r.opened_by)||r.opened_by||"",shift:r.meta.shift,initialArs:num(r.opening_amount),initialUsd:num(r.opening_amount_usd),expectedArs:num(r.expected_amount),expectedUsd:num(r.expected_amount_usd),countedArs:num(r.closing_amount),countedUsd:num(r.closing_amount_usd),diffArs:r.diffArs??null,diffUsd:r.diffUsd??null,closeNote:r.meta.closeNote})),totalText:recent.length+" cierres"})}
  const hasDifference=Math.abs(differenceArs)>=.0099||Math.abs(differenceUsd)>=.0099
  const closeReady=ledgerReady&&countedArs!==""&&countedUsd!==""&&Number.isFinite(Number(countedArs))&&Number.isFinite(Number(countedUsd))&&Number(countedArs)>=0&&Number(countedUsd)>=0&&(!hasDifference||Boolean(note.trim()))
  const title=mode==="open"?"Abrir caja":mode==="movement"?"Registrar movimiento":mode==="handover"?"Libro de novedades":mode==="history"?"Cierres de caja":mode==="report"?"Cierre de caja":"Arqueo y cierre de caja"
  const subtitle=mode==="report"?"Documento final del turno con caja, movimientos y libro de novedades.":mode==="history"?"Reabrí un cierre para consultar la caja y el pase de turno.":mode==="handover"?"Escribí, corregí o borrá novedades durante el turno. Se usará la versión vigente al cerrar caja.":mode==="close"?"Contá el efectivo y revisá el pase de turno antes de cerrar.":mode==="movement"?"Ingresos y egresos manuales quedan vinculados al turno abierto.":"Identificá quién abre la caja, el turno y el efectivo inicial."

  return<>
    <div className={s.actions}>
      <button type="button" className={s.action} onClick={()=>{setPaymentReservationId(null);setPaymentFolioId(null);setPaymentOpen(true)}}>＋ Cobrar reserva</button>
      {session&&physicalMode?<><button type="button" className={s.action} disabled={!ledgerReady} onClick={()=>openMovement("income")}>＋ Añadir efectivo</button><button type="button" className={s.action} disabled={!ledgerReady} onClick={()=>openMovement("expense")}>− Retirar efectivo</button></>:session?<button type="button" className={s.action} disabled={!ledgerReady} onClick={()=>openMovement()}>＋ Movimiento</button>:null}
      {session?<button type="button" className={s.action} onClick={openHandover}>Libro de novedades</button>:null}
      <button type="button" className={s.action} onClick={()=>{setError("");setMode("history")}}>Cierres</button>
      <button type="button" className={`${s.primary} ${s.shiftPrimary}`} data-cash-state={session?"open":"closed"} disabled={!ledgerReady} onClick={openClose} aria-label={session?"Arqueo y cierre":"Abrir caja"}><svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/>{session?<path d="M8 10V7a4 4 0 0 1 8 0v3"/>:<path d="M8 10V7a4 4 0 0 1 7.7-1.5"/>}<path d="M12 14v3"/></svg><span className={s.shiftPrimaryText}><strong>{session?"Arqueo y cierre":"Abrir caja"}</strong><span>{session?(Date.now()-Date.parse(session.opened_at)>=12*3600000?"Turno pendiente de cierre":"Turno abierto"):"Iniciar turno"}</span></span><svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg></button>
    </div>
    {paymentOpen?<ReservationPaymentPanel propertyId={propertyId} reservationId={paymentReservationId} initialFolioId={paymentFolioId} session={session} onClose={()=>{setPaymentOpen(false);setPaymentReservationId(null);setPaymentFolioId(null)}} onSaved={()=>{setPaymentOpen(false);setPaymentReservationId(null);setPaymentFolioId(null);onChanged?.()}}/>:null}
    {mode?<div className={s.overlay} role="dialog" aria-modal="true" aria-label={title}><section className={`${s.panel} ${mode==="report"?s.panelWide:""}`}>
      <header className={s.panelHeader}><div><small>CAJA DIARIA · TURNO MULTIMONEDA</small><h2>{title}</h2><p>{subtitle}</p></div><button type="button" className={s.close} onClick={()=>{setMode(null);setError("")}}>×</button></header>
      <div className={s.body}>
        {error?<div className={s.alert}>{error}</div>:null}
        {!ledgerReady&&["open","close","movement"].includes(mode)&&<p role="alert" className={s.alert}>Los saldos no están verificados. Esperá a que finalice la actualización o cerrá el diálogo y volvé a actualizar.</p>}
        {mode==="open"?<>
          <p className={s.hint}>Contá el fondo que realmente recibís. No se agrega al ingreso del día.</p>{previousTurn?<div style={{padding:12,marginBottom:12,border:"1px solid var(--line)",borderRadius:10}}><b>Último cierre · {cashFmt(previousTurn.closed_at)}</b><p className={s.hint}>Efectivo contado: {cashDual(previousTurn.closing_amount,previousTurn.closing_amount_usd)}. Usalo solo si ese dinero quedó físicamente en caja.</p><button type="button" className={s.secondary} onClick={()=>{setOpeningArs(String(previousTurn.closing_amount||0));setOpeningUsd(String(previousTurn.closing_amount_usd||0))}}>Usar fondo del cierre anterior</button>{parseCashSessionMeta(previousTurn.notes).handoverNote?<p className={s.hint}>{parseCashSessionMeta(previousTurn.notes).handoverNote}</p>:null}{parseCashSessionMeta(previousTurn.notes).handoverPending.length?<div className={s.hint}><b>Pendientes del turno anterior</b><ul>{parseCashSessionMeta(previousTurn.notes).handoverPending.map((item,index)=><li key={index}>{item}</li>)}</ul></div>:null}</div>:null}
          <div className={s.formGrid}>
            <label className={s.field}><span>Nombre de quien abre</span><input value={openingName} maxLength={120} onChange={event=>setOpeningName(event.target.value)} placeholder="Ej. Gabriel" autoFocus/></label>
            <label className={s.field}><span>Turno</span><select value={openingShift} onChange={event=>setOpeningShift(event.target.value)}><option>Mañana</option><option>Tarde</option><option>Noche</option></select></label>
            <label className={s.field}><span>Efectivo inicial ARS</span><input type="number" min="0" step="0.01" value={openingArs} onChange={event=>setOpeningArs(event.target.value)}/></label>
            <label className={s.field}><span>Efectivo inicial USD</span><input type="number" min="0" step="0.01" value={openingUsd} onChange={event=>setOpeningUsd(event.target.value)}/></label>
          </div>
          <div className={s.footer}><button type="button" className={s.secondary} onClick={()=>setMode(null)}>Cancelar</button><button type="button" className={s.save} disabled={saving||!ledgerReady} onClick={openSession}>{saving?"Abriendo…":"Abrir caja"}</button></div>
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
        </>:mode==="history"?<>
          <div className={s.formGrid}><label className={s.field}><span>Desde</span><input type="date" value={historyDraft.from} onChange={e=>updateHistory("from",e.target.value)}/></label><label className={s.field}><span>Hasta</span><input type="date" value={historyDraft.to} onChange={e=>updateHistory("to",e.target.value)}/></label><label className={s.field}><span>Usuario que abrió</span><select value={historyDraft.user} onChange={e=>updateHistory("user",e.target.value)}><option value="all">Todos</option>{historyUsers.map(id=><option key={id} value={id}>{historyProfiles.get(id)||id}</option>)}</select></label><label className={s.field}><span>Vista</span><select value={historyDraft.difference} onChange={e=>updateHistory("difference",e.target.value)}><option value="all">Todos los cierres</option><option value="surplus">Con sobrantes</option><option value="shortage">Con faltantes</option><option value="balanced">Sin diferencias</option></select></label><label className={`${s.field} ${s.fieldFull}`}><span>ID de cierre</span><input value={historyDraft.query} onChange={e=>updateHistory("query",e.target.value)} placeholder="Buscar identificador"/></label></div><div className={s.footer}><button type="button" className={s.secondary} disabled={historyLoading} onClick={()=>{const next=defaultHistory();setHistoryDraft(next);setHistoryFilter(next)}}>Limpiar</button><button type="button" className={s.save} disabled={historyLoading} onClick={()=>{setError("");try{historyBounds(historyDraft);setHistoryFilter({...historyDraft})}catch(err){setError(err.message)}}}>Aplicar</button><button type="button" className={s.secondary} disabled={historyLoading||Boolean(historyError)||!recent.length} onClick={exportHistory}>Exportar Excel</button></div>{historyError?<p role="alert" className={s.alert}>{historyError}</p>:saving||historyLoading?<div className={s.empty}>Cargando cierre…</div>:recent.length?<div className={s.history}><h3>{recent.length} cierres · {historyFilter.from} a {historyFilter.to}</h3><div className={s.historyRows}><div className={`${s.historyRow} ${s.historyHead}`}><span>Turno</span><span>Apertura</span><span>Esperado</span><span>Contado</span><span>Diferencia</span></div>{recent.map(row=><div className={s.historyRow} key={row.id}><span><b>{cashFmt(row.closed_at)}</b><small>{row.meta.shift?`Turno ${row.meta.shift} · `:""}{row.meta.openerName||`Abierta ${cashFmt(row.opened_at)}`}{row.meta.handoverNote||row.meta.handoverPending.length?" · Con novedades":""}</small><small title={row.id}>ID: {String(row.id).slice(0,8)}…</small><small>{historyProfiles.get(row.opened_by)||"Usuario sin identificar"}</small><button type="button" className={s.secondary} style={{height:27,padding:"0 8px",marginTop:4}} onClick={()=>showReport(row)}>Ver cierre</button></span><span>{cashDual(row.opening_amount,row.opening_amount_usd)}</span><span>{cashDual(row.expected_amount,row.expected_amount_usd)}</span><span>{cashDual(row.closing_amount,row.closing_amount_usd)}</span><strong className={Math.abs(row.diffArs)<.01&&Math.abs(row.diffUsd)<.01?s.good:s.bad}>{row.diffArs==null?"No registrado":cashDual(row.diffArs,row.diffUsd)}</strong></div>)}</div></div>:<div className={s.empty}>No hay cierres que coincidan con el período y los filtros.</div>}
        </>:mode==="report"&&report?<CashClosureReport propertyId={propertyId} report={report} onBack={()=>setMode("history")} onClose={()=>setMode(null)} onError={setError}/>:null}
      </div>
    </section></div>:null}
  </>
}