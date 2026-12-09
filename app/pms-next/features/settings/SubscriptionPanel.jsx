"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{LAUNCH_PLAN}from"../../core/releaseProfile.mjs"
import s from"./subscription.module.css"

const STATUS={active:"Activo",trialing:"En prueba",grace:"Período de gracia",past_due:"Pago pendiente",canceled:"Cancelado",inactive:"Sin activar"}
const date=value=>value?new Intl.DateTimeFormat("es-AR").format(new Date(value)):"—"
const money=(amount,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency,maximumFractionDigits:0}).format(amount)
export default function SubscriptionPanel({propertyId}){
 const[state,setState]=useState({loading:true,subscription:null,rooms:0,error:""})
 useEffect(()=>{let alive=true;setState({loading:true,subscription:null,rooms:0,error:""});Promise.all([supabase.rpc("hl_property_subscription_snapshot",{p_property_id:propertyId}),supabase.from("habitaciones").select("id",{count:"exact",head:true}).eq("property_id",propertyId).eq("activa",true)]).then(([a,b])=>{if(!alive)return;if(a.error||a.data?.error||b.error)throw Error("No se pudo consultar el plan.");setState({loading:false,subscription:a.data?.subscription||null,rooms:b.count||0,error:""})}).catch(e=>alive&&setState({loading:false,subscription:null,rooms:0,error:e.message}));return()=>{alive=false}},[propertyId])
 if(state.loading)return <div className={s.loading}>Cargando suscripción…</div>
 if(state.error)return <div role="alert" className={s.error}>{state.error}</div>
 const sub=state.subscription,base=sub?.plan_code===LAUNCH_PLAN.code;
 return <div className={s.page}><section className={s.current}><div className={s.currentCopy}><div className={s.badges}><span>PLAN COMERCIAL</span></div><h2>Habitación Llena</h2><p>{sub?STATUS[sub.status]||sub.status:"Acceso existente sin suscripción comercial asignada."}</p><small>{money(LAUNCH_PLAN.monthlyPrice)} ARS por mes · hasta {LAUNCH_PLAN.roomLimit} habitaciones · {LAUNCH_PLAN.trialDays} días de prueba</small></div><div className={s.currentStats}><article><span>Habitaciones activas</span><b>{state.rooms}</b><small>{base?"Límite contratado: "+(sub.room_limit||LAUNCH_PLAN.roomLimit):"Inventario actual sin modificar"}</small></article><article><span>Vencimiento de prueba</span><b>{date(sub?.trial_ends_at)}</b></article><article><span>Renovación</span><b>{date(sub?.renews_at)}</b></article></div></section><section className={s.detailsCard}><h3>Funciones incluidas</h3><p>Reservas y recepción · Caja y finanzas · Housekeeping · Tarifas · Informes · Equipo y soporte.</p><small>Tu plan no cambia sin confirmación comercial.</small></section><section className={s.detailsCard}><h3>Ampliaciones de tu PMS</h3><p><strong>En desarrollo:</strong> Channel Manager, motor de reservas y facturación electrónica. Estos módulos no están incluidos ni se activan automáticamente.</p><p>Si te interesan, abrí Ayuda y soporte y registrá una consulta comercial. Te confirmaremos disponibilidad, precio e implementación antes de contratar.</p></section></div>
}
