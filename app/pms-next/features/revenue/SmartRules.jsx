"use client"

import {useState} from "react"
import {SaveChanges} from "../../core/SaveChanges"
import {cash,newRule,stamp} from "./smartModel.mjs"
import s from "./smart.module.css"

const fields=[["high","Ocupación alta desde (%)",100],["up","Subir (%)",30],["low","Ocupación baja debajo de (%)",100],["down","Bajar (%)",30],["lead","Hasta cuántos días antes",60],["eventUp","Aumento por fecha especial (%)",30]]
function Field({label,value,onChange,max=100,min=0,step=1}){
  return <label>{label}<input type="number" min={min} max={max} step={step} required value={value??""} onChange={e=>onChange(e.target.value===""?"":Number(e.target.value))}/></label>
}
function Toggle({value,update,children}){
  return <label className={s.check}><input type="checkbox" checked={value} onChange={e=>update(e.target.checked)}/>{children}</label>
}
function Rule({rule:r,change,remove,types,move,index}){
  const [expanded,toggle]=useState(!r.name)
  return <details className={s.box} open={expanded} onToggle={e=>toggle(e.currentTarget.open)}>
    <summary>{index+1}. {r.name||"Nueva regla de ocupación"} · {r.enabled?"Activa":"En pausa"} · {r.change?r.change+" %":"Solo alerta"}</summary>
    <div className={s.fields}>
      <label>Nombre<input maxLength={70} value={r.name} required onChange={e=>change({name:e.target.value})}/></label>
      <label>Medir ocupación de<select value={r.scope} onChange={e=>change({scope:e.target.value})}><option value="each">Cada categoría</option><option value="hotel">Todo el hotel</option><option value="combined">Categorías combinadas</option></select></label>
      <label>Condición<select value={r.test} onChange={e=>change({test:e.target.value})}><option value="gte">Mayor o igual a</option><option value="lt">Menor que</option></select></label>
      <Field label="Ocupación (%)" value={r.threshold} onChange={threshold=>change({threshold})}/>
      <Field label="Variación (%)" value={r.change} min={-30} max={30} onChange={v=>change({change:v})}/>
      <label>Redondear al múltiplo de<select value={r.round} onChange={e=>change({round:Number(e.target.value)})}>{[0,1,10,100,1000].map(v=><option value={v} key={v}>{v||"Sin redondear"}</option>)}</select></label>
      <Field label="Días de anticipación desde" value={r.earliest} max={364} onChange={earliest=>change({earliest})}/>
      <Field label="Días de anticipación hasta" value={r.latest} max={364} onChange={latest=>change({latest})}/>
      <label>Primera noche<input type="date" value={r.from||""} required={!!r.to} onChange={e=>change({from:e.target.value||null})}/></label>
      <label>Última noche<input type="date" min={r.from||undefined} value={r.to||""} required={!!r.from} onChange={e=>change({to:e.target.value||null})}/></label>
    </div>
    <p>Dejá las fechas vacías para mantener la regla todo el año. Usá un porcentaje negativo para bajar el precio o cero para recibir solo una alerta.</p>
    <div className={s.bar}><b>{r.types.length?"Aplicar a":"Todas las categorías"}</b>{[...new Set([...types,...r.types])].map(t=><Toggle key={t} value={r.types.includes(t)} update={on=>change({types:on?[...r.types,t]:r.types.filter(x=>x!==t)})}>{t}{!types.includes(t)&&" (inactiva)"}</Toggle>)}</div>
    <div className={s.bar}><Toggle value={r.enabled} update={enabled=>change({enabled})}>Regla activa</Toggle>
      {index>0&&<button type="button" onClick={move}>Subir prioridad</button>}
      <button type="button" onClick={remove}>Eliminar regla</button>
    </div>
  </details>
}
export default function SmartRules({data,page,draft,setDraft,save,busy}){
  const cfg=draft||data.rules,types=data.categories
  const patch=obj=>setDraft({...cfg,...obj})
  const replace=(k,i,part)=>patch({[k]:cfg[k].map((row,j)=>i===j?{...row,...part}:row)})
  const remove=(k,i)=>patch({[k]:cfg[k].filter((_,j)=>i!==j)})
  const kind=page==="events"?"events":page==="market"?"quotes":"custom"
  const add=()=>patch({[kind]:[...cfg[kind],kind==="events"?{name:"",from:data.start,to:data.start}:kind==="quotes"?{name:"",day:data.start,type:types[0],price:""}:newRule()]})
  const addLabel={events:"Agregar evento",quotes:"Agregar tarifa comparable",custom:"Crear regla o alerta"}[kind]
  const holidays=[...new Set(data.rows.map(r=>r.holiday).filter(Boolean))]
  return <form onSubmit={e=>{e.preventDefault();save(cfg)}} className={s.stack}>
    <fieldset disabled={!data.canWrite||busy} className={s.stack}>
      {kind==="custom"&&<>
        <section className={s.box}><h3>Límites de precios · {cfg.currency}</h3>
          <p>Ingresá el piso y el techo por noche. Si dejás ambos vacíos, rigen los porcentajes de cada regla. Los límites se controlan sobre el precio final.</p>
          {types.map(t=>{
            const b=Object.hasOwn(cfg.bounds,t)?cfg.bounds[t]:{}
            const set=part=>patch({bounds:{...cfg.bounds,[t]:{min:"",max:"",...b,...part}}})
            return <div key={t} className={s.line}><b>{t}</b>{[["min","Mínimo"],["max","Máximo"]].map(([k,label])=><label key={k}>{label}<input type="number" min="0.01" max="999999999999" step="0.01" placeholder="Sin límite" value={b[k]??""} onChange={e=>set({[k]:e.target.value})}/></label>)}</div>
          })}
        </section>
        <section className={s.box}><h3>Reglas predeterminadas</h3><div className={s.fields}>{fields.map(([key,label,max])=><Field key={key} label={label} value={cfg[key]} max={max} onChange={n=>patch({[key]:n})}/>)}</div>
          <div className={s.bar}><Toggle value={cfg.protect} update={protect=>patch({protect})}>Proteger viernes y sábados de rebajas</Toggle>
            <Toggle value={cfg.holidays} update={holidays=>patch({holidays})}>Usar feriados de Argentina</Toggle></div>
          <p>La ocupación alta tiene prioridad sobre los eventos. Si crece el ritmo de reservas y se supera el umbral bajo, se sugiere la mitad de la suba, redondeada hacia arriba. La rebaja cercana requiere que el ritmo no esté creciendo.</p>
        </section>
        <h3>Reglas y alertas personalizadas</h3><p>Se usa la primera regla activa que coincida. Tiene prioridad sobre las predeterminadas. Cada cambio de precio requiere aprobación.</p>
      </>}
      {kind==="events"&&<><h3>Eventos del alojamiento</h3><p>Incluí la primera y la última noche de demanda. La propuesta usa el ajuste de fechas especiales de tus reglas.</p>
        {holidays.map(h=><div key={h} className={s.box}><b>{h}</b> · {Array.from(new Set(data.rows.filter(r=>r.holiday===h).map(r=>stamp(r.day)))).join(", ")}</div>)}</>}
      {kind==="quotes"&&<><h3>Comparación de tarifas · {cfg.currency}</h3><p>Usá precios finales de la misma noche, ocupación y moneda. Las referencias son manuales y no modifican los precios sugeridos.</p></>}
      {cfg[kind].map((r,i)=>{
        const set=part=>replace(kind,i,part),del=()=>remove(kind,i)
        const current=data.rows.find(n=>n.type===r.type&&n.day===r.day)?.current
        if(kind==="custom")return <Rule key={i} rule={r} types={types} change={set} index={i} remove={del} move={()=>{const list=cfg.custom.slice();list.splice(i,1);list.splice(i-1,0,r);patch({custom:list})}}/>
        return <div key={i} className={s.box}><div className={s.fields}>
          <label>{kind==="events"?"Evento":"Hotel comparable"}<input required maxLength={70} value={r.name} onChange={e=>set({name:e.target.value})}/></label>
          {kind==="events"?<>
            <label>Primera noche<input type="date" required value={r.from} onChange={e=>set({from:e.target.value,to:r.to<e.target.value?e.target.value:r.to})}/></label>
            <label>Última noche<input type="date" min={r.from} required value={r.to} onChange={e=>set({to:e.target.value})}/></label>
          </>:<>
            <label>Noche<input type="date" required value={r.day} onChange={e=>set({day:e.target.value})}/></label>
            <label>Categoría<select value={r.type} onChange={e=>set({type:e.target.value})}>{types.map(t=><option key={t}>{t}</option>)}</select></label>
            <Field label="Precio por noche" value={r.price} step={0.01} min={0.01} max={999999999999} onChange={price=>set({price})}/>
            {!!current&&r.price>0&&<span>Tu tarifa es {cash(current,cfg.currency)} · {Math.round(1000*(current/r.price-1))/10} % de diferencia</span>}
          </>}
          <button type="button" onClick={del}>Eliminar</button>
        </div></div>
      })}
      <div className={s.bar}><button type="button" onClick={add} disabled={cfg[kind].length>=({events:30,custom:20,quotes:100})[kind]}>+ {addLabel}</button></div>
    </fieldset>
    {data.canWrite&&<div className={s.foot}>{draft&&<button type="button" onClick={()=>setDraft(null)}>Descartar cambios</button>}
      <SaveChanges dirty={!!draft||data.currencyChanged} busy={busy} type="submit" label="Guardar cambios" cleanLabel="Sin cambios pendientes"/></div>}
  </form>
}
