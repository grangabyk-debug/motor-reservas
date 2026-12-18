"use client"

import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {allRateRows} from "../rates/rateWorkspaceData"
import {buildPerformance} from "../reports/reportPerformance.mjs"
import RevenueDeepMetrics from "./RevenueDeepMetrics"
import PriceLabsPanel from "./PriceLabsPanel"
import {aggregate,cash,move,reason,sign,simulate,stamp} from "./smartModel.mjs"
import s from "./smart.module.css"

export function Insights({data,propertyId,property,days}){
  const [stats,set]=useState(null),[error,fail]=useState(false),[extra,expand]=useState(false)
  const currency=data.rules.currency,from=data.start,to=days.at(-1),previous=move(from,-days.length)
  useEffect(()=>{
    let current=true
    Promise.all([
      allRateRows(()=>supabase.from("habitaciones").select("id,tipo").eq("property_id",propertyId).eq("activa",true)),
      allRateRows(()=>supabase.from("reservas").select("id,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,fecha_entrada,fecha_salida,estado,no_show,tipo_estadia,tarifa_noche,descuento_importe,moneda,canal_reserva,tentative_expires_at,tentative_expired_at").eq("property_id",propertyId).lte("fecha_entrada",to).gt("fecha_salida",previous).is("merged_into_id",null))
    ]).then(([rooms,raw])=>{
      const reservations=raw.filter(r=>r.estado!=="tentativa"||(!r.tentative_expired_at&&!(Date.parse(r.tentative_expires_at)<=Date.now())))
      const calc=(a,b)=>buildPerformance({rooms,reservations,from:a,to:b,currency,baseCurrency:currency})
      if(current)set([calc(from,to),calc(previous,move(from,-1))])
    }).catch(()=>{if(current)fail(true)})
    return ()=>{current=false}
  },[propertyId,from,to,previous,currency])
  const a=aggregate(data.rows),daily=days.map(day=>aggregate(data.rows.filter(r=>r.day===day)))
  return <div className={s.stack}>
    <div className={s.stats}>{[["Ocupación sobre cupo útil",a.occupancy+" %"],["Noches vendidas",a.sold],["Nuevas en 7 días",a.pickup],["En los 7 días previos",a.previous]].map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
    <section className={s.box}><h3>Ocupación reservada por noche</h3>
      <div className={s.chart}>{daily.map((a,i)=><div key={days[i]} title={stamp(days[i])}><small>{a.occupancy}%</small><i style={{height:Math.max(2,a.occupancy)+"px"}}/><small>{days[i].slice(-2)}</small></div>)}</div>
      <p>Las altas de cada semana cuentan noches de reservas que siguen vigentes para este período.</p>
    </section>
    {!stats?<p>{error?"No se pudieron leer los indicadores.":"Calculando indicadores…"}</p>:<>
      <div className={s.scroll}><table className={s.list}><thead><tr>{["Período","ADR estimado","RevPAR estimado","Alojamiento","Noches con importe en "+currency].map(n=><th key={n}>{n}</th>)}</tr></thead>
        <tbody>{stats.map((r,i)=><tr key={i}><td>{i?stamp(previous)+" a "+stamp(move(from,-1)):stamp(from)+" a "+stamp(to)}</td>
          {[r.adr,r.revpar,r.revenue].map((v,j)=><td key={j}>{cash(v,currency)}</td>)}<td>{r.currencyNights} de {r.sold}</td></tr>)}</tbody></table></div>
      <p>El informe de rendimiento calcula la tarifa media por noche y el ingreso por habitación activa con reservas asignadas en {currency}. Excluye extras y otras monedas.</p>
      <section className={s.box}><h3>Origen de reservas</h3>{stats[0].channels.length?stats[0].channels.map(c=><p key={c.name}>{c.name} · {c.sold} noches · {cash(c.revenue,currency)}</p>):<p>Sin reservas asignadas en el período.</p>}</section>
    </>}
    <RevenueDeepMetrics propertyId={propertyId} currency={currency}/>
    {data.canWrite&&<details onToggle={e=>expand(e.currentTarget.open)}><summary>Integración opcional con PriceLabs</summary>{extra&&<PriceLabsPanel propertyId={propertyId} property={property}/>}</details>}
  </div>
}
export function History({data,undo,propertyId}){
  const [past,set]=useState([])
  useEffect(()=>{let live=true
    supabase.from("hotel_revenue_recommendations").select("id,title,status,window_start").eq("property_id",propertyId).order("created_at",{ascending:false}).limit(30).then(({data})=>{if(live)set(data||[])})
    return ()=>{live=false}
  },[propertyId])
  return <div className={s.stack}><h3>Registro de actividad</h3><p>Hasta 300 decisiones para las noches seleccionadas. Solo se puede restaurar un precio que siga intacto.</p>
    {data.history.length?<div className={s.scroll}><table className={s.list}><thead><tr>{["Registro","Noche","Categoría","Regla","Antes","Propuesta","Estado",""].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{data.history.map(h=>{
      const r=h.detail,c=r.pricing.rate_currency
      return <tr key={h.id}><td>{new Date(h.decided_at).toLocaleString("es-AR",{timeZone:data.timezone,dateStyle:"short",timeStyle:"short"})} · {h.mine?"Vos":"Equipo"}</td>
        <td>{stamp(r.day)}</td><td>{r.type}</td><td>{reason(r)}</td><td>{cash(r.current,c)}</td><td>{cash(r.target,c)}</td><td>{h.undone_at?"Deshecha":h.superseded_at?"Reemplazada":h.decision==="apply"?"Aplicada":"Rechazada"}</td>
        <td>{!h.undone_at&&!h.superseded_at&&data.canWrite&&<button onClick={()=>undo(h)}>Deshacer</button>}</td></tr>
    })}</tbody></table></div>:<p className={s.box}>Todavía no hay decisiones para estas noches.</p>}
    {past.length>0&&<details><summary>Revisiones de la versión anterior</summary>{past.map(r=><p key={r.id}>{r.window_start} · {r.title} · {r.status==="dismissed"?"Descartada":"Revisada"}</p>)}</details>}
  </div>
}
export function Review({action,rows,currency,close,submit,busy,history}){
  const [share,set]=useState(100),est=simulate(rows,share)
  const apply=action==="apply",undo=action==="undo"
  return <div className={s.stack}>
    <p>{apply?"Se actualiza el precio de las habitaciones activas de cada categoría y noche. Las reservas existentes y las restricciones se conservan.":undo?(history.decision==="apply"?"Se restaurará el importe anterior si el calendario sigue intacto.":"Se volverá a evaluar esta noche."):"Se omitirán estas propuestas hasta que deshagas la decisión. Los precios se conservan."}</p>
    <div className={s.scroll}><table className={s.list+" "+s.review}><thead><tr><th>Noche</th><th>Categoría</th><th>Anterior</th><th>Propuesta</th></tr></thead><tbody>{rows.map(r=><tr key={r.rev}><td>{stamp(r.day,{day:'numeric',month:'short'})}</td><td>{r.type}</td><td>{cash(r.current,currency)}</td><td>{cash(r.target,currency)}</td></tr>)}</tbody></table></div>
    {apply&&<section className={s.box}><h3>Simular ingresos · {est.left} noches disponibles</h3>
      <label>Si vendés el {share} % del cupo restante<input type="range" min={0} max={100} step={5} value={share} onChange={e=>set(Number(e.target.value))}/></label>
      <div className={s.bar}>{cash(est.before,currency)} → {cash(est.after,currency)} <b>{sign(est.change)}{cash(est.change,currency)}</b></div>
      <p>Escenario a igual volumen de ventas, sin descuentos ni comisiones. La demanda puede variar.</p></section>}
    <div className={s.foot}><button disabled={busy} onClick={close}>Volver</button><button className={s.primary} disabled={busy} onClick={submit}>{busy?"Guardando…":undo?"Confirmar y deshacer":apply?"Confirmar precios":"Confirmar rechazo"}</button></div>
  </div>
}
