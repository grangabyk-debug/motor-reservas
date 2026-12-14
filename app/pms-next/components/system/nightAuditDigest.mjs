// Shared, deterministic wording from persisted audit results. No AI provider or guessed data.
const phaseLabels={preventive:"Revisión preventiva",review:"Revisión nocturna",summary:"Resumen gerencial"}
const labels={recorded:"Registrado",pending:"Con pendientes",failed:"Error",not_recorded:"Sin registro"}
const countsLabels={no_confirmed_net_payment:"Reservas sin pago confirmado ni depósito retenido",checkout_room_folio_balance:"Habitaciones con saldo al vencimiento",no_linked_issued_internal_receipt:"Pagos sin recibo interno vinculado",payment_status_needs_review:"Estados de pago no reconocidos",payment_status_checkout_discrepancy:"Pagos con criterio distinto al check-out",checkout_folio_currency_review:"Monedas de folio por revisar",arrival_pending:"Llegadas pendientes",departure_pending:"Salidas pendientes"}
export function auditDetail(r){
 const parts=Object.entries(r?.counts||{}).filter(([,v])=>Number.isSafeInteger(v)&&v>0).map(([k,v])=>(countsLabels[k]||k)+": "+v)
 if(Number.isSafeInteger(r?.open_cash_sessions)&&r.open_cash_sessions>0)parts.push("Cajas abiertas: "+r.open_cash_sessions)
 if(Number.isSafeInteger(r?.unassigned_reservations)&&r.unassigned_reservations>0)parts.push("Reservas sin habitación: "+r.unassigned_reservations)
 return parts.join(" · ")
}
export function auditText(data){
 if(!Array.isArray(data?.rows)||!data.local_date)throw Error("Resumen no disponible.")
 if(!data.rows.length)return "No hay revisiones registradas para hoy ni ayer. No se puede confirmar un cierre contable."
 return data.rows.map(r=>r.audit_date+" · "+(phaseLabels[r.phase]||"Revisión")+": "+(labels[r.status]||"Estado no disponible")+(auditDetail(r)?" — "+auditDetail(r):"")).join("\n")+"\nEl cierre contable efectivo aún no está verificado."
}
export function auditNotifications(data,reads=new Set()){
 if(!Array.isArray(data?.rows))return []
 return data.rows.filter(r=>r.phase!=="summary"&&(r.status==="failed"||r.status==="pending"||r.phase==="preventive"&&r.status==="recorded"&&auditDetail(r))).map(r=>{
 const id="night-audit:"+r.audit_date+":"+r.phase+":"+r.attempt_no
 return {id,kind:"operation",priority:r.status==="failed"?"high":"normal",icon:"warning",title:(phaseLabels[r.phase]||"Auditoría")+" · "+(r.status==="recorded"?"Incidencias":labels[r.status]),detail:r.audit_date+" · "+(auditDetail(r)||"Revisá el resultado guardado."),target:"finance",financeTab:"nightaudit",createdAt:r.captured_at,read:reads.has(id)}
 })
}
