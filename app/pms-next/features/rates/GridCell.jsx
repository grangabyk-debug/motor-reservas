import {useRef,useState} from "react"
import {flags,fieldValue,rowLabels} from "./matrixEdits.mjs"
import {rateKey} from "./rateMatrixModel.mjs"
import ui from "./matrix.module.css"

const number=new Intl.NumberFormat("es-AR",{maximumFractionDigits:2})
export default function GridCell({field,category,day,cells,edit,canEdit,today,disabled}){
 const [input,setInput]=useState(null),[error,setError]=useState("")
 const button=useRef(),cancel=useRef(false)
 const {changes,final,stage}=edit
 const flag=flags.includes(field),price=field==="price"
 const values=cells.map(n=>changes[rateKey(n.room.id,day)]?.values[field]??fieldValue(n,field,final))
 const changed=cells.some(n=>changes[rateKey(n.room.id,day)]?.values[field]!==undefined)
 const same=values.every(v=>v===values[0]),v=same?values[0]:null
 const valid=values.filter(x=>x!=null),low=Math.min(...valid),high=Math.max(...valid)
 const mixed=flag?"Parcial":valid.length?number.format(low)+(low===high?"*":"–"+number.format(high)):"—"
 const value=!same?mixed:flag?v?"Sí":"No":v==null||!v&&field==="max_stay"?"—":number.format(v)
 const blocked=price&&cells.every(n=>changes[rateKey(n.room.id,day)]?.values.stop_sell??n.row?.stop_sell)
 const label=[category,day,rowLabels[field],value,cells.length+" hab.",blocked?"Venta cerrada":"",price&&cells.some(n=>n.source==="category")?"Incluye tarifa heredada":"",!same&&valid.length<values.length?"Faltan tarifas":"",field==="max_stay"?"0 quita el límite":""].filter(Boolean).join(" · ")
 const readOnly=!canEdit||disabled||day<today
 function focusNext(){
  const td=button.current?.closest("td")
  const next=td?.nextElementSibling?.querySelector("button:not(:disabled)")
  if(next)next.click()
  else requestAnimationFrame(()=>button.current?.focus())
 }
 function commit(advance){
  if(cancel.current||input===null)return
  try{
   if(input!==String(v??""))stage(cells,day,field,input)
   cancel.current=true;setInput(null);setError("")
   if(advance)focusNext()
  }catch(e){setError(e.message);edit.warn(e.message);requestAnimationFrame(()=>button.current?.parentNode?.querySelector("input")?.focus())}
 }
 return <td data-edited={changed} data-blocked={blocked} data-past={day<today} className={ui.cell}>
  <button ref={button} type="button" title={label} aria-label={label} aria-pressed={flag?(same?v:"mixed"):undefined} data-flag={flag} data-price={price} disabled={readOnly} hidden={input!==null} onClick={()=>{
   if(flag){try{stage(cells,day,field,!v)}catch(e){edit.warn(e.message)}}
   else{cancel.current=false;setInput(String(v??""))}
  }}>{flag?<span className={ui.check} aria-hidden="true">{!same?"−":v?"✓":""}</span>:value}</button>
  {input!==null&&<input aria-label={"Editar "+label} aria-invalid={!!error} title={error||label} autoFocus inputMode={price?"decimal":"numeric"} value={input} onFocus={e=>e.target.select()} onChange={e=>{setInput(e.target.value);setError("")}}
   onBlur={()=>commit(false)} onKeyDown={e=>{
    if(e.key==="Escape"){e.preventDefault();cancel.current=true;setInput(null);setError("");edit.warn("");requestAnimationFrame(()=>button.current?.focus())}
    if(e.key==="Enter"){e.preventDefault();commit(true)}
   }}/>}
 </td>
}
