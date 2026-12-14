"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../lib/supabase"
import s from"./billing.module.css"
const states={trialing:"En prueba",active:"Activo",grace:"En gracia",past_due:"Vencido",expired:"Vencido",suspended:"Suspendido",cancelled:"Cancelado",canceled:"Cancelado",pending:"Pendiente",paused:"Pausado"}
const liveLabels={not_configured:"Faltan credenciales comerciales",unsafe_credentials:"Credenciales incompatibles",provider_unavailable:"No se pudo verificar la conexión",seller_unverified:"Titular comercial no confirmado",seller_verified:"Titular comercial verificado"}
const money=(n,c)=>{if(n==null||!Number.isFinite(Number(n)))return "—";try{return new Intl.NumberFormat("es-AR",{style:"currency",currency:c}).format(Number(n))}catch{return "—"}}
const date=v=>v&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat("es-AR",{timeZone:"America/Argentina/Buenos_Aires"}).format(new Date(v)):"—"
async function get(section){const{data}=await supabase.auth.getSession();const r=await fetch("/api/platform/billing/diagnostic?section="+section,{headers:{Authorization:"Bearer "+(data.session?.access_token||"")},cache:"no-store"});const j=await r.json();if(!r.ok)throw Error(j.error||"No disponible");return j}
export default function CommercialOverview(){
 const[contracts,setContracts]=useState(null),[live,setLive]=useState(null),[error,setError]=useState(""),[liveError,setLiveError]=useState(""),[busy,setBusy]=useState(false),[checking,setChecking]=useState(false)
 async function refresh(){setBusy(true);setError("");try{const j=await get("commercial");setContracts(j.contracts)}catch(e){setContracts(null);setError(e.message)}finally{setBusy(false)}}
 async function check(){setChecking(true);setLiveError("");try{setLive(await get("live"))}catch(e){setLive(null);setLiveError(e.message)}finally{setChecking(false)}}
 useEffect(()=>{refresh();check()},[])
 const registered=contracts?.filter(p=>p.contract)||[]
 const active=registered.filter(p=>p.contract.status==="active")
 const trial=registered.filter(p=>p.contract.status==="trialing")
 return <><section className={s.card}><div className={s.top}><div><h2>Contratos de suscripción</h2><p>Información comercial registrada de cada propiedad. No equivale a pagos acreditados.</p></div><button className="hl-admin-secondary" type="button" disabled={busy} onClick={refresh}>{busy?"Actualizando…":"Actualizar"}</button></div>
 {error&&<p role="alert">{error}</p>}
 {contracts&&<><div className={s.metrics}><div><small>Contratos registrados</small><strong>{registered.length}</strong></div><div><small>Estado activo registrado</small><strong>{active.length}</strong></div><div><small>En prueba (estado registrado)</small><strong>{trial.length}</strong></div></div><div className={s.paymentScroll}><table><thead><tr><th>Propiedad</th><th>Estado del contrato</th><th>Abono acordado</th><th>Fin de prueba / renovación</th><th>Referencia externa</th></tr></thead><tbody>{contracts.map(p=><tr key={p.propertyId}><td>{p.name}<br/><small>{p.rooms} habitaciones</small></td><td>{p.contract?(states[p.contract.status]||p.contract.status):"Sin contrato"}</td><td>{p.contract?money(p.contract.amount,p.contract.currency)+(p.contract.cycle==="monthly"?" / mes":""):"—"}</td><td>{date(p.contract?.status==="trialing"?p.contract.trialEndsAt:p.contract?.renewsAt)}</td><td>{p.contract?.providerLinked?"Registrada":"—"}</td></tr>)}</tbody></table>{!contracts.length&&<p>No hay propiedades registradas.</p>}</div></>}
 {!contracts&&!error&&<p role="status">Consultando contratos…</p>}</section>
 <section className={s.card}><div className={s.top}><div><h2>Mercado Pago · Cuenta comercial</h2><p>Preparación de producción, independiente de las cuentas de prueba y de los hoteles.</p></div><button type="button" className="hl-admin-secondary" disabled={checking} onClick={check}>{checking?"Verificando…":"Verificar cuenta"}</button></div>{liveError&&<p role="alert">{liveError}</p>}
 {live&&<><p role="status">{liveLabels[live.status]||"Sin verificar"}</p><dl>{[["Access Token comercial",live.configuration.accessToken],["Secreto de notificaciones",live.configuration.webhook],["Identificador del vendedor",live.configuration.seller],["Identificador de la aplicación",live.configuration.application]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v?"Configurado":"Pendiente"}</dd></div>)}</dl></>}
 <p className={s.note}>Cobros reales desactivados. La verificación no crea suscripciones ni realiza cargos.</p></section></>
}
