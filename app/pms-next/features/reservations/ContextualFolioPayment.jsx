"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import ReservationPaymentPanel from"../finance/ReservationPaymentPanel"
import s from"./reservationFolioBilling.module.css"

// Reuse the same payment implementation and current cash-session requirement.
// The caller stays mounted, preserving the selected reservation and folio.
export default function ContextualFolioPayment({propertyId,reservationId,folioId,advance,onClose,onSaved}){
 const[state,setState]=useState({loading:true,session:null,error:""})
 useEffect(()=>{let cancelled=false;async function read(){try{const{data,error}=await supabase.from("hotel_cash_sessions").select("id,status").eq("property_id",propertyId).eq("status","open").order("opened_at",{ascending:false}).limit(1).maybeSingle();if(error)throw error;if(!cancelled)setState({loading:false,session:data||null,error:""})}catch(err){if(!cancelled)setState({loading:false,session:null,error:err?.message||"No se pudo verificar la caja del turno."})}}read();return()=>{cancelled=true}},[propertyId])
 if(state.loading||state.error)return <div className={s.overlay} role="dialog" aria-modal="true" aria-label="Registrar pago"><div className={s.modal}><h2>Registrar pago</h2><p role="status">{state.loading?"Consultando el turno de caja…":state.error}</p><footer><button type="button" onClick={onClose}>Cancelar</button></footer></div></div>
 return <ReservationPaymentPanel propertyId={propertyId} reservationId={reservationId} initialFolioId={folioId} advance={advance} actualReceiptsOnly={!!advance} session={state.session} onClose={onClose} onSaved={onSaved}/>
}
