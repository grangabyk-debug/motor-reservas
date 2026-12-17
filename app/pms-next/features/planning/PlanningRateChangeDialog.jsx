"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import PmsViewportDialog from"../../components/system/PmsViewportDialog"
import{operationalMoney as money}from"../../core/operationalPrices.mjs"
import{planningMoveSummary}from"./planningCalendarPresentation.mjs"
import GridIcon from"./PlanningGridIcons"
import s from"./planningMoveReview.module.css"

const date=value=>value?new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z")).replace(".",""):"—"

export default function PlanningRateChangeDialog({change,onKeep,onReprice,onCancel,saving=false}){
 const[result,setResult]=useState(null),[reviewed,setReviewed]=useState(null)
 useEffect(()=>{
  if(!change||change.group)return
  let live=true
  supabase.rpc("hl_preview_rate_move",{res_id:change.reservationId,rid:change.roomId,a:change.start,b:change.end}).then(({data,error})=>{
   if(live)setResult({change,data,error})
  },()=>{if(live)setResult({change,error:{message:"No se pudo consultar la tarifa."}})})
  return()=>{live=false}
 },[change])
 if(!change)return null
 const quote=change.group?change.groupQuote:result?.change===change?result.data:null
 const loading=change.groupLoading||!change.group&&result?.change!==change
 const{before,after,delta,reviewCategory}=planningMoveSummary(change,quote)
 const{sourceRoom:source,targetRoom:target,currency="ARS",dateChanged,midStay}=change
 const duration=change.kind==="duration",extension=duration&&change.newNights>change.oldNights
 const categoryStep=reviewCategory&&reviewed!==change
 const heading=categoryStep?"Cambiar categoría de habitación":duration?(extension?"Ampliar estadía":"Acortar estadía"):change.kind==="date"?"Cambiar fechas":dateChanged?"Cambiar habitación y fechas":delta===0?"Mover reserva":"Revisar cambio de tarifa"
 const hasTarget=quote?.average!=null&&Number.isFinite(Number(quote.average))&&Number(quote.average)>=0&&after!==null&&before!==null
 const roomBox=(room,label)=><div><small>{label}</small><b>{room?.tipo||"Sin categoría"}</b><span>Hab. {room?.nombre||"—"}</span></div>
 return <PmsViewportDialog label={heading} width={462} busy={saving} onClose={onCancel}>
  <section className={s.review}>
   <header><h3>{heading}</h3><button type="button" aria-label="Cancelar movimiento" disabled={saving} onClick={onCancel}><GridIcon name="close"/></button></header>
   <div className={s.guest}><GridIcon name="guest"/><div>{change.guest&&<b>{change.guest}</b>}<small>Reserva {change.reference||change.reservationId}</small></div></div>
   {change.kind==="room"?<div className={s.route}>{roomBox(source,"Origen")}<GridIcon name="next"/>{roomBox(target,"Destino")}</div>:null}
   {duration||dateChanged?<div className={s.dates}>
    <div><small>Fechas actuales</small><b>{date(change.oldStart)} – {date(change.oldEnd)}</b></div>
    <div><small>Nuevas fechas</small><b>{date(change.start)} – {date(change.end)}</b></div>
   </div>:<p>{midStay?"Solo se traslada el tramo pendiente. ":""}{date(change.start)} – {date(change.end)}</p>}
   {categoryStep?<><p>Al continuar vas a poder revisar la tarifa antes de guardar el movimiento.</p>
    <footer><button type="button" disabled={saving} onClick={onCancel}>Cancelar</button><button className={s.primary} type="button" disabled={saving} onClick={()=>setReviewed(change)}>Revisar tarifa</button></footer>
   </>:loading||!hasTarget?<><p role="status">{loading?"Consultando el precio de la estadía…":result?.change===change&&result.error?.message||change.rateIssue||"No se pudo confirmar la tarifa de destino."}</p><footer><button type="button" onClick={onCancel}>Cerrar</button></footer></>:<>
    <div className={s.cost}>
     <div><small>Alojamiento actual</small><b>{money(before,currency)}</b></div>
     <div><small>Nuevo alojamiento</small><b>{money(after,currency)}</b><span>{delta===0?"Sin diferencia":(delta>0?"+":"−")+money(Math.abs(delta),currency)}</span></div>
    </div>
    <p>{quote.name?quote.name+" · ":""}{change.group?"Importes del tramo seleccionado":"Importes de alojamiento"} antes de descuentos manuales. Los pagos registrados se conservan.</p>
    {duration?<p>{extension?"Se mantiene el precio contratado y se suman las noches nuevas a la tarifa vigente.":"Se recalcula la estadía para las noches restantes."}</p>:dateChanged?<p>Las nuevas fechas requieren recalcular la tarifa.</p>:null}
    <footer>
     <button type="button" disabled={saving} onClick={onCancel}>Cancelar</button>
     {duration?<button type="button" className={s.primary} disabled={saving} onClick={onKeep}>{saving?"Guardando…":"Confirmar "+change.newNights+(change.newNights===1?" noche":" noches")}</button>:<>
      {!dateChanged&&<button type="button" disabled={saving||change.dateChanged} onClick={onKeep}>{saving?"Guardando…":"Mantener tarifa"}</button>}
      <button type="button" className={s.primary} disabled={saving||!hasTarget} onClick={()=>onReprice(change)}>{saving?"Guardando…":delta===0?"Confirmar movimiento":"Aplicar tarifa nueva"}</button>
     </>}
    </footer>
   </>}
  </section>
 </PmsViewportDialog>
}
