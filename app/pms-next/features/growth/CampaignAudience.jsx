"use client"
import {useState} from "react"
import {audience,audienceTitle,cleanSearch,events,offsets,rules,segments} from "./campaignModel.mjs"
import s from "./campaigns.module.css"

export function Counts({d,stats}){
  const n=audience(stats,d)
  return <div className={s.counts}><div><strong>{n.eligible}</strong> correos únicos con permiso</div>
    {[[n.total,"Perfiles del segmento"],[n.missing,"Sin autorización de email"],[n.blocked,"Bajas o restricciones"],[n.invalid,"Sin email válido o de intermediario"],[n.duplicates,"Direcciones repetidas"],...(d.exclude?[[n.future,"Con próximas estadías"]]:[])].map(([amount,label])=><div key={label}><span>{label}</span><b>{amount}</b></div>)}
  </div>
}
function SelectSegment({label,value,set}){
  return <label>{label}<select value={value} onChange={e=>set(e.target.value)}>
    {Object.entries(segments).map(([id,[title]])=><option value={id} key={id}>{title}</option>)}
  </select></label>
}
export function Audience({data,initial,select,saveResource,reload,manage,hotel,busy}){
  const [q,search]=useState(""),[config,setConfig]=useState(null),[title,rename]=useState(""),[creating,create]=useState(false),[editing,update]=useState(null)
  function edit(next){setConfig(next);if(initial&&next)select(next)}
  const items=[...data.items.filter(r=>!r.archived&&r.kind==="segment"),...Object.entries(segments).map(([id,[name,hint]])=>({content:{name,hint,segment:id,refine:"all",exclude:false}}))]
  const visible=items.filter(r=>cleanSearch(r.content.name).includes(cleanSearch(q)))
  function choose(d,custom=false,source=null){
    edit(rules(d));create(custom);update(source);rename(source?.content.name||"")
  }
  async function save(){
    if(await saveResource("segment",{...config,name:title.trim()},editing)){if(initial)select(config);edit(null);search("")}
  }
  return config?<div className={s.dual}>
    <div className={s.stack}><h3>{audienceTitle(config)}</h3><Counts d={config} stats={data.stats}/><button onClick={()=>edit(null)}>Elegir otro segmento</button></div>
    <div className={s.stack}><h3>{editing?"Editar segmento":creating?"Crear segmento":"Opciones adicionales"}</h3>
      <p>Alojamiento · {hotel}</p>
      <SelectSegment label="Segmento" value={config.segment} set={v=>edit({...config,segment:v})}/>
      <SelectSegment label="Además debe pertenecer a" value={config.refine} set={v=>edit({...config,refine:v})}/>
      <div className={s.notice}>Solo se incluyen correos con consentimiento explícito vigente.</div>
      <label className={s.check}><input type="checkbox" checked={config.exclude} onChange={e=>edit({...config,exclude:e.target.checked})}/>Excluir direcciones con estadías futuras</label>
      {creating?<><label>Nombre del segmento<input maxLength={100} value={title} onChange={e=>rename(e.target.value)}/></label><button className={s.primary} disabled={busy||!title.trim()} onClick={save}>Guardar segmento</button></>:
      <div className={s.row}><button onClick={()=>create(true)}>Guardar como segmento</button>
      <button className={s.primary} onClick={()=>{select(config);edit(null)}}>{initial?"Usar segmento":"Crear campaña con este segmento"}</button></div>}
    </div>
  </div>:<>
    <div className={s.split}><input type="search" placeholder="Buscar segmento" aria-label="Buscar segmento" value={q} onChange={e=>search(e.target.value)}/>
      <button className={s.primary} onClick={()=>choose({segment:"all",refine:"all",exclude:false},true)}>+ Crear segmento</button></div>
    <div className={s.split}><small>{hotel} · Actualizado {new Date(data.checked).toLocaleTimeString("es-AR",{timeZone:data.zone,hour:"2-digit",minute:"2-digit"})}</small><button disabled={busy} onClick={reload}>Actualizar ahora</button></div>
    <div className={s.segments}>{visible.map(row=>{
      const d=row.content,n=audience(data.stats,d)
      return <article key={row.id||d.segment}>
        <h3>{d.name}</h3><div><strong>{n.eligible}</strong><small>Correos con permiso</small></div>
        <div><b>{n.total} perfiles</b><small>{d.hint||audienceTitle(d)}</small></div>
        <div className={s.row}><button onClick={()=>choose(d)}>{initial?"Seleccionar":"Ver segmento"}</button>{row.id&&manage&&<><button onClick={()=>choose(d,true,row)}>Editar segmento</button><button onClick={()=>manage(row)}>Archivar</button></>}</div>
      </article>
    })}</div>
    {!visible.length&&<p>No se encontraron segmentos.</p>}
  </>
}
export function Schedule({d,patch,data}){
  return <div className={s.stack}><h3>Elegí cuándo se usaría la campaña</h3>
    {d.timing==="event"?<>
      <label>Evento del huésped<select disabled={d.type==="ota"} value={d.event} onChange={e=>patch({event:e.target.value,offset:"0"})}>{Object.entries(events).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      {offsets.includes(d.event)&&<label>{d.event==="after"?"Días después":"Días antes"}<input type="number" min="0" max={d.type==="ota"?30:365} step="1" value={d.offset} onChange={e=>patch({offset:e.target.value})}/></label>}
      {d.type==="ota"&&<small>Recuperación de OTA · Hasta 30 días después del check-out. Se excluyen los correos de intermediarios detectados.</small>}
    </>:<>
      <label className={s.check}><input type="radio" name="timing" checked={d.timing==="now"} onChange={()=>patch({timing:"now"})}/>Inmediata al activar</label>
      <label className={s.check}><input type="radio" name="timing" checked={d.timing==="date"} onChange={()=>patch({timing:"date"})}/>Fecha y hora específicas</label>
      {d.timing==="date"&&<label>Fecha<input type="date" min={data.today} value={d.date} onChange={e=>patch({date:e.target.value})}/></label>}
    </>}
    {d.timing!=="now"&&<label>Hora local<input type="time" value={d.time} onChange={e=>patch({time:e.target.value})}/></label>}
    <p>Zona horaria del hotel · {data.zone.replaceAll("_"," ")}</p>
    <div className={s.notice}>Esta opción se guarda en el borrador. No se programan tareas ni se envían correos.</div>
  </div>
}
