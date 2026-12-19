"use client"

import{useCallback,useEffect,useMemo,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import usePmsAutoRefresh from"../../core/usePmsAutoRefresh"
import s from"./finance.module.css"
import v from"./financeOverview.module.css"
import{prettyDay}from"../reception/deskModel.mjs"
import{financialTotals,financialReservationStatus}from"./financePresentationModel.mjs"

function iso(date){return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,10)}
function money(value,currency="ARS"){return new Intl.NumberFormat("es-AR",{style:"currency",currency,maximumFractionDigits:2}).format(Number(value||0))}
function startFor(period){const now=new Date();now.setHours(0,0,0,0);if(period==="today")return now;if(period==="7")return new Date(now.getTime()-6*86400000);if(period==="month")return new Date(now.getFullYear(),now.getMonth(),1);return new Date(now.getTime()-29*86400000)}
const RECENT_STEP=5

export default function FinanceDashboard({propertyId,navigation}){
  const[period,setPeriod]=useState("30")
  const[rooms,setRooms]=useState([])
  const[reservations,setReservations]=useState([])
  const[payments,setPayments]=useState([])
  const[loading,setLoading]=useState(true)
  const[error,setError]=useState("")
  const[recentLimit,setRecentLimit]=useState(RECENT_STEP)

  const load=useCallback(async()=>{
    if(!propertyId)return
    const from=iso(startFor(period));const today=iso(new Date())
    setLoading(true);setError("")
    try{
      const[roomRes,resRes,payRes]=await Promise.all([
        supabase.from("habitaciones").select("id,nombre").eq("property_id",propertyId).eq("activa",true),
        supabase.from("reservas").select("id,nombre_huesped,habitacion_id,fecha_entrada,fecha_salida,noches,precio_total,moneda,estado,no_show,canal_reserva,created_at").eq("property_id",propertyId).gte("fecha_salida",from).lte("fecha_entrada",today).neq("estado","cancelada").order("created_at",{ascending:false}),
        supabase.from("pagos").select("id,monto,moneda,estado,created_at,reserva_id,metodo,refunded_amount").eq("property_id",propertyId).gte("created_at",`${from}T00:00:00`).order("created_at",{ascending:false}),
      ])
      if(roomRes.error)throw roomRes.error;if(resRes.error)throw resRes.error;if(payRes.error)throw payRes.error
      setRooms(roomRes.data||[]);setReservations(resRes.data||[]);setPayments(payRes.data||[])
    }catch(err){setError(err?.message||"No se pudo cargar el resumen financiero.")}
    finally{setLoading(false)}
  },[propertyId,period])
  useEffect(()=>{load()},[load])
  usePmsAutoRefresh(propertyId,load,["reservas","pagos","habitaciones"])
  useEffect(()=>{setRecentLimit(RECENT_STEP)},[period,propertyId])

  const totals=useMemo(()=>financialTotals(reservations,payments),[reservations,payments])
  const recent=reservations.slice(0,recentLimit),hasMoreRecent=recentLimit<reservations.length,showingExpanded=recentLimit>RECENT_STEP
  const controls=<div className={s.financeControls} data-hl-bar>{navigation}<div className={s.periodControl}><span>Período</span><div className={s.periods} data-hl-tabs="compact" aria-label="Período financiero">{[["today","Hoy"],["7","7 días"],["30","30 días"],["month","Este mes"]].map(([id,label])=><button key={id} className={period===id?s.active:""} aria-pressed={period===id} onClick={()=>setPeriod(id)}>{label}</button>)}</div></div></div>
  if(loading)return <div className={s.financeBody}>{controls}<div className={s.empty} role="status">Cargando indicadores financieros…</div></div>
  return <div className={s.financeBody}>{controls}
    {error&&<div className={s.alert}>{error}</div>}
    {!error&&<section className={v.overview}><header><h2>Resumen financiero por moneda</h2><p>Valor de las reservas que coinciden con el período y cobros confirmados registrados en él. No equivale al ingreso devengado ni al saldo de caja.</p></header><div className={v.scroll}><table><thead><tr><th>Moneda</th><th>Valor total de reservas</th><th>Cobros netos de devoluciones</th></tr></thead><tbody>{totals.map(row=><tr key={row.currency}><th>{row.currency}</th><td>{money(row.booked,row.currency)}</td><td>{money(row.collected,row.currency)}</td></tr>)}</tbody></table>{!totals.length&&<p>No hay movimientos o reservas para mostrar.</p>}</div><footer>Los importes de distintas monedas no se suman. Consultá Caja diaria para movimientos físicos e Informes para ocupación, ADR y RevPAR.</footer></section>}
    <article className={s.glass}><header><div><h2>Reservas recientes</h2></div></header>{!recent.length?<div className={s.empty}>No hay reservas en el período seleccionado.</div>:<><div className={s.table}><div className={s.tableHead}><span>Huésped</span><span>Entrada</span><span>Noches</span><span>Canal</span><span>Total</span><span>Estado</span></div>{recent.map(row=><div className={s.tableRow} key={row.id}><b>{row.nombre_huesped}</b><span>{prettyDay(row.fecha_entrada)}</span><span>{row.noches||0}</span><span>{row.canal_reserva||"Directa"}</span><span>{money(row.precio_total,row.moneda||"ARS")}</span><span className={s.status}>{financialReservationStatus(row)}</span></div>)}</div>{reservations.length>RECENT_STEP?<div style={{display:"flex",justifyContent:"center",alignItems:"center",gap:8,padding:"11px 12px 13px",borderTop:"1px solid var(--line)"}}>{hasMoreRecent?<button type="button" onClick={()=>setRecentLimit(value=>Math.min(reservations.length,value+RECENT_STEP))} style={{height:34,padding:"0 13px",border:"1px solid var(--line)",borderRadius:10,background:"var(--panelSolid)",color:"var(--text)",font:"inherit",fontSize:10.5,fontWeight:850,cursor:"pointer"}}>↓ Ver {Math.min(RECENT_STEP,reservations.length-recentLimit)} más</button>:null}{showingExpanded?<button type="button" onClick={()=>setRecentLimit(RECENT_STEP)} style={{height:34,padding:"0 13px",border:"1px solid var(--line)",borderRadius:10,background:"var(--panelSolid)",color:"var(--muted)",font:"inherit",fontSize:10.5,fontWeight:850,cursor:"pointer"}}>↑ Mostrar menos</button>:null}</div>:null}</>}</article>
  </div>
}
