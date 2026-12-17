import{boardLabel}from"./boardBasis.mjs"
import{operationalMoney as money}from"../../core/operationalPrices.mjs"
export default function PackageBreakdown({item}){
 const lines=(item.habitaciones_detalle||[]).filter(d=>d.direct_rate_plan_snapshot?.package_items?.length)
 if(!lines.length)return null
 return <details style={{padding:12,border:"1px solid var(--line)",borderRadius:10}}>
 <summary>Servicios incluidos en alojamiento</summary>
 <p>Desglose neto del precio contratado. Estos importes ya forman parte del alojamiento.</p>
 {lines.map((d,i)=>{
  const p=d.direct_rate_plan_snapshot,qty=Number(p.guests||d.huespedes),nights=Number(d.noches||item.noches)
  const factor=p.mode==="percent"&&p.value<0&&!p.protect_meals?1+Number(p.value)/100:1
  return <section key={i}><b>{d.nombre} · {p.name}{boardLabel(p.board_basis)}</b>
  {p.package_items.map(x=>{
   const count=nights*(x.charge_mode==="per_person_night"?qty:1)
   return <p key={x.id}>{x.name} × {count} · {money(count*Number(x.amount)*factor,item.moneda)}</p>
  })}</section>
 })}
 </details>
}
