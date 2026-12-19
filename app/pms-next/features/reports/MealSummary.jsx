import {breakfastTotals} from "./breakfast.mjs"
import s from "./receptionReports.module.css"

export default function MealSummary({rows}){
 const pending=breakfastTotals[3].value(rows)
 return <div className={s.mealHeader}>
  <dl aria-label="Desayunos de las filas visibles">
   {breakfastTotals.map(({key,label,value})=><div key={key} data-kind={key}>
    <dt>{key==="pax"?"A preparar":label}</dt>
    <dd>{value(rows)}</dd>
   </div>)}
  </dl>
  {pending>0&&<p role="status">Revisá el régimen de {pending===1?"1 huésped":pending+" huéspedes"}. El total a preparar solo incluye porciones confirmadas.</p>}
 </div>
}
