import{resolveNight}from"./rateMatrixModel.mjs"
import s from"./rates.module.css"
export default function Seasons({dates,rooms,index,setDraft,locked,today}){
 const named=new Map()
 for(const r of rooms)for(const day of dates){
  const label=resolveNight(r,day,index).row?.season_name
  if(!label||day<today)continue
  const key=JSON.stringify([label,r.tipo])
  if(!named.has(key))named.set(key,{label,type:r.tipo,days:new Map()})
  const {days}=named.get(key)
  if(!days.has(day))days.set(day,[])
  days.get(day).push(String(r.id))
 }
 if(!named.size)return <p>Para identificar una temporada, escribí su nombre al editar el intervalo.</p>
 return <details><summary>Temporadas del período visible · {named.size}</summary>
 {[...named].map(([key,{label,type,days}])=>{
 const ranges=[]
 for(const day of [...days.keys()].sort()){
  const last=ranges.at(-1),ids=days.get(day)
  if(last&&Date.parse(day)-Date.parse(last.to)===86400000&&last.ids.join()===ids.join())last.to=day
  else ranges.push({from:day,to:day,ids})
 }
 return ranges.map(({from,to,ids})=><div className={s.templateRow} key={key+from}><b>{label} · {type}</b><small>{from} a {to} · {ids.length} hab.</small>
 <button disabled={!!locked} onClick={()=>setDraft({season:label,ids,from,to,weekdays:[0,1,2,3,4,5,6],mode:"price",value:"",extraRanges:[]})}>Editar intervalo</button></div>)
 })}
 </details>
}
