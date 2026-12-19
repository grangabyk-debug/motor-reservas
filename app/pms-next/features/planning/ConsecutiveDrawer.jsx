"use client"
import {useEffect} from "react"
import s from"./planning.module.css"
import w from"./reservationWizard.module.css"
import ReservationHolder from"./ReservationHolder"
import ReservationSplitStayOptions from"./ReservationSplitStayOptions"
import ReservationPolicyReview from"./ReservationPolicyReview"
import{chooseRooming}from"../../../../lib/bookingBeds.mjs"
import {splitPrice} from "./consecutiveStayModel.mjs"
const date=v=>v.split("-").reverse().join("/")
const money=(value,currency)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS"}).format(value)
export function ConsecutiveChoice({draft,setDraft,dailySnapshot,guests,taxConfig,disabled,proceed}){
 const incompatible=draft.directPlanCode?.trim()||draft.extraLines?.length||Number(draft.discountValue)>0&&draft.discountType!=="none"
 function select(option){
  const segments=option.segments.map(t=>{
   const room=dailySnapshot.rooms.find(r=>String(r.id)===t.roomId)
   return {...t,beds:chooseRooming(room,guests)}
  })
  const roomIds=segments.map(s=>s.roomId)
  setDraft(d=>({...d,roomId:roomIds[0],roomIds,roomAssignments:Object.fromEntries(roomIds.map(id=>[id,{guests}])),roomMinors:Object.fromEntries(roomIds.map(id=>[id,d.minorCount??""])),roomSelectionManual:true,deferRoom:false,groupHold:null,splitStay:{segments,expected:splitPrice(option.net,taxConfig)},rate:0,discountType:"none",discountValue:0,roomPlans:{},explicitPlans:{},directPlan:null,planPolicy:null,planKey:null,planReview:[],cancellationPolicyId:d.planPolicy?d.policyBeforePlan:d.cancellationPolicyId}))
  proceed()
 }
 return <>{!!incompatible&&<p>Para elegir dos tramos quitá primero el código, los extras o los descuentos de la reserva.</p>}
 <ReservationSplitStayOptions snapshot={dailySnapshot} start={draft.start} end={draft.end} guests={guests} disabled={disabled||!!incompatible} formatNet={v=>money(splitPrice(v,taxConfig),draft.currency)} onSelect={select}/></>
}
export default function ConsecutiveDrawer({propertyId,draft,setDraft,drawerStep,setDrawerStep,visibleError,cancellationPolicies,originValid,selectedPolicy,saving,onClose,onDiscard,onNext,onSave,taxConfig}){
 const segments=draft.splitStay.segments,total=splitPrice(segments.reduce((sum,s)=>sum+s.net,0),taxConfig),amount=s=>s===segments[0]?splitPrice(s.net,taxConfig):total-splitPrice(segments[0].net,taxConfig)
 useEffect(()=>{
  if(draft.splitStay.expected!==total)setDraft(d=>d.splitStay?{...d,splitStay:{...d.splitStay,expected:total}}:d)
 },[total,draft.splitStay.expected,setDraft])
 const title=["Estadía","Cambio de habitación","Titular","Confirmación"]
 function go(i){
  if(!i)setDraft(d=>({...d,splitStay:null,roomIds:[],roomId:"",roomAssignments:{},roomMinors:{},rate:0}))
  setDrawerStep(i)
 }
 return <div className={s.drawerShade+" "+w.shade}><aside role="dialog" aria-modal="true" aria-label="Reserva en dos tramos" className={s.createDrawer+" "+w.drawer}>
 <header className={s.drawerHeader}><div><small>Dos tramos · Paso {drawerStep+1} de 4</small><h2>{title[drawerStep]}</h2></div><button className={s.close} onClick={()=>onClose()} disabled={saving} aria-label="Cerrar">×</button></header>
 <nav className={s.stepNav}>{title.map((t,i)=><button disabled={saving||i>drawerStep} key={t} aria-current={i===drawerStep?"step":undefined} onClick={()=>go(i)}><span>{i+1}</span>{i===1?"Tramos":t}</button>)}</nav>
 <div className={w.wizardLayout}><div key={drawerStep} className={s.drawerBody}><div className={s.stepPanel}>
 {visibleError&&<p role="alert">{visibleError}</p>}
 {drawerStep===2?<ReservationHolder {...{propertyId,draft,setDraft}}/>:<>
 <section className={w.chapter}><h3>{drawerStep===3?[draft.firstName,draft.lastName].join(" "):"Una estadía con un cambio de habitación"}</h3>
 <p className={w.tip}>{draft.guests+(draft.sharedCount||0)} pasajeros · {draft.sharedCount||0} sin cargo · {draft.channel} · Cambio el {date(segments[0].end)}</p>
 <p>Una reserva a tarifa base, con un solo ingreso y saldo total. Cada habitación conserva el detalle de sus noches. Agregá los servicios después de confirmar.</p></section>
 {segments.map((t,i)=><section className={w.chapter} key={t.roomId}><div className={w.chapterHead}><h3>{i+1}. {t.name} · {t.category}</h3><strong>{money(amount(t),draft.currency)}</strong></div>
 <p>{date(t.start)} al {date(t.end)} · {t.nights} noche(s)</p><small>{t.beds?.matrimonial||0} camas matrimoniales · {t.beds?.individual||0} individuales</small>
 {drawerStep===3&&i===segments.length-1&&<ReservationPolicyReview policy={selectedPolicy} total={total} priceReady currency={draft.currency}/>}</section>)}
 {drawerStep===3&&<div className={s.formGrid}><label>Política de la estadía<select value={draft.cancellationPolicyId||""} onChange={e=>setDraft(d=>({...d,cancellationPolicyId:e.target.value}))}><option value="">Elegí una política</option>{cancellationPolicies.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <label>Estado<select value={draft.status||"confirmada"} onChange={e=>setDraft(d=>({...d,status:e.target.value}))}><option value="confirmada">Confirmada</option><option value="pendiente">Pendiente</option><option value="tentativa">Tentativa</option></select></label>
 <label className={s.fullField}>Notas para los dos tramos<textarea maxLength={1760} value={draft.notes||""} onChange={e=>setDraft(d=>({...d,notes:e.target.value}))}/></label></div>}
 </>}
 </div></div>
 <aside className={w.staySidebar}><header><small>Total de ambos tramos</small><b>{money(total,draft.currency)}</b><span>Sin cobros automáticos</span></header>
 <div className={w.stayFacts}>{segments.map(t=><div key={t.roomId}><b>{t.name}</b><span>{date(t.start)} al {date(t.end)}</span><b>{money(amount(t),draft.currency)}</b></div>)}</div></aside></div>
 <footer className={s.drawerFooter}><div><button className={s.dangerLink} disabled={saving} onClick={onDiscard}>Descartar</button><button disabled={saving} onClick={()=>go(drawerStep-1)}>Atrás</button></div>
 <button className={s.primary} disabled={saving||!originValid||drawerStep===3&&(!selectedPolicy||draft.splitStay.expected!==total)} onClick={()=>drawerStep===3?onSave():onNext()}>{drawerStep===3?"Crear reserva":"Continuar"}</button></footer></aside></div>
}
