"use client"

import {useState} from "react"
import {aggregate,cash,linkedPrices,open,reason,sign,stamp,status} from "./smartModel.mjs"
import s from "./smart.module.css"

function Actions({r,review,allowed}){
  if(!open(r)||!allowed)return null
  const key=r.type+" · "+stamp(r.day)
  return <div className={s.actions}>
    <button aria-label={"Aprobar "+key} title="Aprobar" onClick={()=>review("apply",[r])}>✓</button>
    <button aria-label={"Rechazar "+key} title="Rechazar" onClick={()=>review("dismiss",[r])}>⊘</button>
  </div>
}
export function Calendar({data,days,activeTypes,review,inspect}){
  const [collapsed,set]=useState([])
  const toggle=t=>set(collapsed.includes(t)?collapsed.filter(x=>x!==t):[...collapsed,t])
  const currency=data.rules.currency
  const byDay=days.map(day=>data.rows.filter(r=>r.day===day))
  const byKey=new Map(data.rows.map(r=>[r.day+"|"+r.type,r]))
  const all=activeTypes.every(t=>collapsed.includes(t))
  return <>
    <div className={s.key}><button onClick={()=>set(all?[]:activeTypes)}>{all?"＋ Expandir todo":"− Contraer todo"}</button>
      <span>Ocupación del hotel · {currency}</span><span className={s.signal}>Propuesta</span>
      <span className={s.limitText}>◥ Límite</span><span className={s.doneText}>◤ Aplicada</span>
    </div>
    <div className={s.scroll} tabIndex={0} aria-label="Calendario de tarifas">
      <table className={s.grid}><thead><tr>{days.map((day,i)=>{
        const stats=aggregate(byDay[i])
        return <th key={day} data-weekend={byDay[i][0]?.weekend} scope="col">
          <small>{stamp(day,{weekday:"short"})}</small><b>{stamp(day,{day:"numeric",month:"short"})}</b>
          <span data-high={stats.occupancy>=data.rules.high}>{stats.capacity?stats.occupancy+" %":"—"}</span>
        </th>
      })}</tr></thead>
      <tbody><tr><th colSpan={days.length} className={s.band}><span>Eventos</span></th></tr>
        <tr>{byDay.map(([r],i)=><td key={i} data-weekend={r?.weekend} className={s.event}>{[r?.event,r?.holiday].filter(Boolean).map((name,j)=><span key={j}>{name}</span>)}</td>)}</tr>
      </tbody>
      {activeTypes.map(t=><tbody key={t}><tr><th scope="rowgroup" colSpan={days.length} className={s.band}>
        <button aria-expanded={!collapsed.includes(t)} onClick={()=>toggle(t)}>{collapsed.includes(t)?"＋":"−"} {t}</button>
      </th></tr>
      {!collapsed.includes(t)&&<tr>{days.map(d=>{
        const r=byKey.get(d+"|"+t)
        if(!r)return <td key={d}>—</td>
        return <td key={d} data-weekend={r.weekend} data-limit={r.limited||r.blocked==="outside"} data-done={r.decision==="apply"}>
          <button className={s.cell} onClick={()=>inspect(r)} aria-label={[t,stamp(d),r.left+" disponibles",cash(r.current,currency),status(r)].join(", ")}>
            <small>{r.left} disp.</small><u>{cash(r.current,currency)}</u>
            {open(r)?<em>{r.target>r.current?"↑":"↓"} {cash(r.target,currency)}</em>:<small>{r.stayAdvice?"Estadía mínima":status(r)}</small>}
          </button>
          <Actions r={r} allowed={data.canWrite&&!data.currencyChanged} review={review}/>
        </td>
      })}</tr>}</tbody>)}
      </table>
    </div>
    <p>Seleccioná una celda para consultar disponibilidad, editar el precio o calcular diferenciales. Los días destacados son viernes y sábados.</p>
  </>
}
export function RateList({data,rows,review,inspect}){
  const [filter,setFilter]=useState("Pendiente"),[kind,setKind]=useState(""),[q,search]=useState(""),[selected,set]=useState([])
  const can=data.canWrite&&!data.currencyChanged
  const visible=rows.filter(r=>(!filter||status(r)===filter)&&(!kind||reason(r)===kind)&&[r.type,reason(r),r.event,r.holiday].join(" ").toLowerCase().includes(q.trim().toLowerCase()))
  const valid=visible.filter(open),picked=valid.filter(r=>selected.includes(r.rev))
  const reset=()=>{set([]);setKind("");search("");setFilter("")}
  return <div className={s.stack}>
    <div className={s.bar}>
      <label>Buscar<input type="search" value={q} placeholder="Evento o categoría" onChange={e=>{search(e.target.value);set([])}}/></label>
      <label>Regla o alerta<select value={kind} onChange={e=>{setKind(e.target.value);set([])}}><option value="">Todas</option>{[...new Set(rows.map(reason))].map(n=><option key={n}>{n}</option>)}</select></label>
      <label>Estado<select value={filter} onChange={e=>{setFilter(e.target.value);set([])}}><option value="">Todos</option>{[...new Set(["Pendiente",...rows.map(status)])].map(n=><option key={n}>{n}</option>)}</select></label>
      <button onClick={reset}>Limpiar filtros</button>
    </div>
    {can&&<div className={s.bar}><strong>{picked.length} seleccionadas</strong>
      <button disabled={!picked.length} onClick={()=>review("dismiss",picked)}>Rechazar selección</button>
      <button disabled={!picked.length} className={s.primary} onClick={()=>review("apply",picked)}>Revisar y aprobar</button><small>Máximo 60 por lote</small>
    </div>}
    {visible.length?<div className={s.scroll}><table className={s.list}>
      <thead><tr>{can&&<th><input type="checkbox" aria-label="Seleccionar hasta 60 propuestas" disabled={!valid.length} checked={!!picked.length&&picked.length===Math.min(valid.length,60)} onChange={e=>set(e.target.checked?valid.slice(0,60).map(r=>r.rev):[])}/></th>}
        {["Regla o alerta","Categoría","Noche","Ocupación","Actual","Propuesta","Estado","Acciones"].map(x=><th key={x}>{x}</th>)}</tr></thead>
      <tbody>{visible.map(r=><tr key={r.rev}>
        {can&&<td><input type="checkbox" aria-label={"Seleccionar "+r.type+" "+r.day} checked={selected.includes(r.rev)} disabled={!open(r)||picked.length>=60&&!selected.includes(r.rev)} onChange={e=>set(e.target.checked?[...selected,r.rev]:selected.filter(x=>x!==r.rev))}/></td>}
        <td><button onClick={()=>inspect(r)}>{reason(r)}</button></td><td>{r.type}</td><td>{stamp(r.day)}</td><td>{r.occ} %</td>
        <td>{cash(r.current,data.rules.currency)}</td><td>{open(r)?cash(r.target,data.rules.currency):"—"}</td>
        <td>{status(r)}{r.limited&&" · Límite"}</td><td><Actions r={r} allowed={can} review={review}/></td>
      </tr>)}</tbody>
    </table></div>:<p className={s.box}>No hay resultados con estos filtros. Podés ver todas las noches con «Limpiar filtros».</p>}
  </div>
}
export function Detail({row:r,data,review,inspect,days,goRates}){
  const [tab,setTab]=useState("Propiedad"),[price,setPrice]=useState(r.current??""),[diff,setDiff]=useState({}),[error,warn]=useState("")
  const peers=data.rows.filter(x=>x.day===r.day),cfg=data.rules,fmt=n=>cash(n,cfg.currency)
  const quotes=cfg.quotes.filter(x=>x.type===r.type&&x.day===r.day)
  const can=data.canWrite&&!data.currencyChanged
  function preview(){
    try{review("apply",linkedPrices(peers,r,Number(price),diff,cfg.bounds))}catch(e){warn(e.message)}
  }
  return <div className={s.stack}>
    <div className={s.fields}>
      <label>Noche<select value={r.day} onChange={e=>inspect(data.rows.find(x=>x.type===r.type&&x.day===e.target.value))}>{days.map(d=><option value={d} key={d}>{stamp(d)}</option>)}</select></label>
      <label>Categoría<select value={r.type} onChange={e=>inspect(peers.find(x=>x.type===e.target.value))}>{peers.map(x=><option key={x.type}>{x.type}</option>)}</select></label>
    </div>
    <div className={s.stats}>{[["Disponibles",r.left],["Ocupación",r.occ+" %"],["Vendidas",r.sold],["Cupo de grupo",r.held]].map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
    <div className={s.bar}>{["Propiedad","Comparación","Reglas y alertas"].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
    {tab==="Propiedad"&&<>
      <p>{r.arrivals} llegadas · {r.departures} salidas · {Math.max(0,r.sold-r.arrivals)} continúan alojadas</p>
      <p>Mínimo {r.minStay} noches · Máximo {r.maxStay||"sin límite"} · Llegadas {r.cta?"cerradas":"abiertas"} · Salidas {r.ctd?"cerradas":"abiertas"}</p>
      {data.hasRates&&<button onClick={goRates}>Abrir tarifas y restricciones</button>}
      {can&&!r.blocked&&!r.decision&&<section className={s.box}>
        <div className={s.bar}><label>Precio final · {cfg.currency}<input type="number" min="0.01" step="0.01" value={price} onChange={e=>setPrice(e.target.value)}/></label>
          <button onClick={preview}>Revisar precio manual</button></div>
        <details><summary>Establecer diferenciales para esta noche</summary><p>Usá {r.type} como base. Elegí las categorías y ajustá la diferencia en {cfg.currency}.</p>
          {peers.filter(x=>x.type!==r.type).map(x=><div className={s.line} key={x.type}>
            <label className={s.check}><input type="checkbox" checked={Object.hasOwn(diff,x.type)} disabled={!!x.blocked||!!x.decision} onChange={e=>{const copy={...diff};if(e.target.checked)setDiff({...diff,[x.type]:Number((x.current-r.current).toFixed(2))});else{delete copy[x.type];setDiff(copy)}}}/>{x.type}</label>
            {Object.hasOwn(diff,x.type)?<><label>Diferencia<input type="number" step="0.01" value={diff[x.type]} onChange={e=>setDiff({...diff,[x.type]:e.target.value})}/></label><b>{fmt(Number(price)+Number(diff[x.type]))}</b></>:<span>{fmt(x.current)}</span>}
          </div>)}
        </details>
        {error&&<p role="alert">{error}</p>}
      </section>}
    </>}
    {tab==="Comparación"&&<>{quotes.length?quotes.map((q,i)=><p key={i}>{q.name} · {fmt(q.price)} · Tu tarifa {fmt(r.current)}</p>):<p>Sin precios comparables. Cargalos en «Comparación» para esta categoría y noche.</p>}</>}
    <section className={s.box}><h3>{status(r)} · {reason(r)}</h3>
      <p>{r.pickup} noches vendidas en los últimos 7 días frente a {r.previous} en los 7 anteriores para esta fecha. {r.rule&&"Ocupación evaluada de "+r.ratio+" %."}</p>
      {(r.holiday||r.event)&&<p>{[r.holiday,r.event].filter(Boolean).join(" · ")}</p>}
      {r.limited&&<p>La propuesta alcanzó el límite configurado.</p>}
      {r.stayAdvice&&<p>Por la ocupación alta, evaluá exigir dos noches. Las restricciones se revisan por separado.</p>}
      {open(r)&&<div className={s.bar}><strong>{fmt(r.current)} → {fmt(r.target)} · {sign(r.pct)}{r.pct} % solicitado</strong><Actions r={r} allowed={can} review={review}/></div>}
    </section>
  </div>
}
