import {rowLabels,flags} from "./matrixEdits.mjs"
import s from "./rates.module.css"
import ui from "./matrix.module.css"

export default function IntervalConditions({draft,patch,saving}){
 if(!["weekly","price","percent","amount","derive"].includes(draft.mode))return null
 const conditions=draft.conditions||{}
 const field=k=>({value:conditions[k]??"",onChange:e=>patch({conditions:{...conditions,[k]:e.target.value}})})
 const count=Object.values(conditions).filter(Boolean).length
 return <details className={ui.combined}>
 <summary>Restricciones del intervalo{count?" ("+count+")":""}</summary>
 <fieldset className={ui.planFields} disabled={!!saving}>
 <div className={s.formGrid}>{["min_stay","max_stay"].map(k=><label key={k} className={s.field}>{rowLabels[k]}<input type="number" min={k==="max_stay"?0:1} max={365} step={1} placeholder="Conservar" {...field(k)}/></label>)}</div>
 <small>Con 0 se quita el máximo de noches.</small>
 {flags.map(k=><label key={k} className={s.field}>{rowLabels[k]}<select {...field(k)}><option value="">Conservar</option><option value="true">Sí</option><option value="false">No</option></select></label>)}
 </fieldset></details>
}
export function ReviewConditions({sample}){
 if(!sample?.conditions)return null
 return <small>{Object.entries(sample.conditions).map(([k,v])=>rowLabels[k]+" "+(typeof v==="boolean"?v?"sí":"no":v??"sin límite")).join(" · ")}</small>
}
