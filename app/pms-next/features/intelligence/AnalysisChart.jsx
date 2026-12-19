"use client"

import {useEffect,useRef,useState} from "react"
import {dateText,delta,exportTable,format,measures} from "./analysisModel.mjs"
import s from "./detailed.module.css"

const shapes={
  chart:<path d="M3 20h18M6 16V9m6 7V4m6 12v-6"/>,
  table:<><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M10 4v16"/></>,
  expand:<path d="M14 4h6v6m0-6-7 7m-3 9H4v-6m0 6 7-7"/>,
  close:<path d="m6 6 12 12M6 18 18 6"/>,
  download:<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>,
  info:<><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.3"/></>,
  arrow:<path d="m9 5 7 7-7 7"/>
}
export function Icon({name}){
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[name]}</svg>
}
export function Dialog({title,close,children,wide=false}){
  const ref=useRef(null)
  useEffect(()=>{const node=ref.current;node.showModal();return ()=>node.close()},[])
  return <dialog ref={ref} className={s.dialog} aria-label={title} data-wide={wide} onCancel={e=>{e.preventDefault();close()}}>
    <header className={s.dialogHead}><h2>{title}</h2><button className={s.icon} aria-label="Cerrar" onClick={close}><Icon name="close"/></button></header>
    {children}
  </dialog>
}
export function Change({value,past,metric}){
  const d=delta(value,past,metric)
  if(!d)return <span className={s.missing}>Sin base</span>
  return <span className={s.change} data-tone={d.value===0?"same":d.value>0?"up":"down"}>{d.text}</span>
}
function saveTable(rows,key,currency){
  const blob=new Blob([exportTable(rows,key,currency)],{type:"text/csv;charset=utf-8"})
  const url=URL.createObjectURL(blob),a=document.createElement("a")
  a.href=url
  a.download="inteligencia-"+key+"-"+currency+".csv"
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),2000)
}
const describe=row=>row.start?dateText(row.start,true)+(row.start!==row.end?" – "+dateText(row.end,true):""):row.label
function Table({rows,metric,currency,wide}){
  return <div className={s.tableWrap} data-wide={wide} tabIndex={0}><table>
    <thead><tr><th>Detalle</th><th>{measures[metric]}</th><th>Comparación</th><th>Variación</th></tr></thead>
    <tbody>{rows.map((row,i)=><tr key={i}>
      <td>{describe(row)}</td><td>{format(row[metric],metric,currency)}</td>
      <td title={row.prior?describe(row.prior):undefined}>{format(row.prior?.[metric],metric,currency)}</td>
      <td><Change value={row[metric]} past={row.prior?.[metric]} metric={metric}/></td>
    </tr>)}</tbody>
  </table></div>
}
const color=i=>"var(--series"+i+")"
function Legend({series,comparison}){
  return <div className={s.legend}>
    {series.map((item,i)=><span key={i}><i style={{background:color(i)}}/>{item.label}</span>)}
    {comparison&&<span><i className={s.line}/>{comparison}</span>}
  </div>
}
function scaleUp(value){
  const unit=10**Math.floor(Math.log10(value||1))
  return ([1,1.2,1.6,2,2.4,3,4,5,6,8,10].find(n=>unit*n>=value)||10)*unit
}
function Plot({rows,metric,currency,series,comparison,big,goal}){
  const [cursor,point]=useState(null),[width,resize]=useState(0),ref=useRef(null)
  useEffect(()=>{
    const ro=new ResizeObserver(([entry])=>resize(Math.floor(entry.contentRect.width)))
    ro.observe(ref.current)
    return ()=>ro.disconnect()
  },[])
  const parts=metric==="revenue"||metric==="sold"
  const vals=rows.flatMap(r=>[r[metric],r.prior?.[metric],r.goal]).filter(Number.isFinite)
  const high=metric==="occupancy"?100:scaleUp(Math.max(1,...vals))
  const low=Math.min(0,...vals)
  const floor=low<0?-scaleUp(-low):0
  const h=big?340:182,top=12,bottom=h-(big?39:32),left=51,right=12
  const W=Math.max(width,220,rows.length*(rows[0]?.start?10:36)+left+right)
  const step=(W-left-right)/Math.max(1,rows.length)
  const y=v=>bottom-((v-floor)/(high-floor))*(bottom-top)
  const x=i=>left+step*i
  const bar=Math.min(60,step*.76)
  const stride=Math.max(1,Math.ceil((rows[0]?.start?50:30)/step))
  const find=i=>Math.max(0,Math.min(rows.length-1,i))
  const active=cursor===null?null:rows[cursor]
  const path=get=>rows.map((r,i)=>{
    const n=get(r)
    if(!Number.isFinite(n))return ""
    const prev=i>0?get(rows[i-1]):null
    return (Number.isFinite(prev)?"V":"M"+x(i)+" ")+y(n)+"H"+x(i+1)
  }).join(" ")
  const compared=rows.some(r=>r.prior&&r.prior[metric]!=null)
  const labels=parts?series:[{label:measures[metric]}]
  function keyboard(e){
    if(e.key==="Escape"){point(null);return}
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return
    e.preventDefault()
    const index=e.key==="End"?rows.length-1:e.key==="Home"?0:find((cursor||0)+(e.key==="ArrowRight"?1:-1))
    point(index)
    const host=ref.current
    if(x(index)<host.scrollLeft+left||x(index+1)>host.scrollLeft+width)host.scrollLeft=x(index)-width/2
  }
  const split=(row,item)=>item.types.reduce((n,t)=>n+(row.byType.get(t)?.[metric]||0),0)
  return <>
    <div ref={ref} className={s.plot} tabIndex={0} role="group"
      aria-label={measures[metric]+". Usá las flechas para recorrer los valores."}
      onKeyDown={keyboard} onBlur={()=>point(null)} onFocus={()=>point(0)}
      onPointerLeave={e=>{if(e.pointerType==="mouse")point(null)}}>
      <div style={{width:W,height:h,position:"relative"}} onPointerMove={e=>{
        if(e.pointerType==="mouse")point(find(Math.floor((e.clientX-e.currentTarget.getBoundingClientRect().left-left)/step)))
      }} onClick={e=>point(find(Math.floor((e.clientX-e.currentTarget.getBoundingClientRect().left-left)/step)))}>
        <svg width={W} height={h} aria-hidden="true" className={s.graph}>
          {Array.from({length:5},(_,i)=>{
            const n=floor+(high-floor)*i/4
            return <g key={i}><line x1={left} x2={W-right} y1={y(n)} y2={y(n)} className={s.guide}/>
              <text x={left-7} y={y(n)+4} textAnchor="end">{format(n,metric,currency,true)}</text></g>
          })}
          {active&&<rect x={x(cursor)} width={step} y={top} height={bottom-top} className={s.hover}/>}
          {rows.map((r,i)=>{
            const start=x(i)+(step-bar)/2
            let sum=0
            const caption=r.label.length>14?r.label.slice(0,12)+"…":r.label
            const dense=caption.length*6.2>step-3&&!r.start
            return <g key={i}>
              {labels.map((item,j)=>{
                const n=parts?split(r,item):r[metric]
                if(!Number.isFinite(n)||!n)return null
                const a=y(sum),b=y(sum+n)
                sum+=n
                return <rect key={j} x={start} width={bar} y={Math.min(a,b)} height={Math.abs(a-b)} fill={color(j)} rx={Math.min(1.5,bar/10)}/>
              })}
              {i%stride===0&&<text x={x(i)+step/2} y={bottom+17} textAnchor="middle">{dense?caption.slice(0,Math.max(2,Math.floor(step/6.2)-1))+"…":caption}</text>}
            </g>
          })}
          {floor<0&&<line x1={left} x2={W-right} y1={y(0)} y2={y(0)} stroke="currentColor"/>}
          {compared&&<path d={path(r=>r.prior?.[metric])} className={s.comparePath}/>}
          {goal&&<path d={path(r=>r.goal)} className={s.goalPath}/>}
        </svg>
        {active&&<div className={s.tip} role="status" style={{left:Math.max(ref.current.scrollLeft+5,Math.min(x(cursor)+step+4,ref.current.scrollLeft+width-202))}}>
          <strong>{describe(active)}</strong>
          <div>{measures[metric]} <b>{format(active[metric],metric,currency)}</b></div>
          {active.prior&&<div>{describe(active.prior)} <b>{format(active.prior[metric],metric,currency)}</b></div>}
          {goal&&<div>Objetivo <b>{format(active.goal,metric,currency)}</b></div>}
          {parts&&series.map((item,i)=>{const n=split(active,item);return n?<div key={i}>{item.label} <b>{format(n,metric,currency)}</b></div>:null})}
        </div>}
      </div>
    </div>
    <div className={s.legend}><Legend series={labels} comparison={compared?comparison:null}/>{goal&&<span><i className={s.goalLine}/>Objetivo</span>}</div>
  </>
}
export default function AnalysisChart({title,rows,series,currency,comparison,main=false,measure,choose,grain,group,goal}){
  const [selected,set]=useState("revenue"),[table,toggle]=useState(false),[wide,expand]=useState(false)
  const metric=main?measure:selected
  const available=rows.some(r=>r[metric]!=null||r.prior?.[metric]!=null)
  const hasValues=rows.some(r=>r.sold||r.prior?.sold)
  const target=main&&goal>0&&metric==="revenue"
  const body=large=><>
    <div className={s.chartTools}>
      {!main&&!large&&<h3>{title}</h3>}
      {main?<div className={s.metrics} aria-label="Indicador principal">
        {Object.entries(measures).map(([id,name])=><button key={id} aria-pressed={metric===id} onClick={()=>choose(id)}>{name}</button>)}
      </div>:<select aria-label={"Indicador de "+title} value={selected} onChange={e=>set(e.target.value)}>
        {["revenue","sold","adr","net"].map(k=><option key={k} value={k}>{measures[k]}</option>)}
      </select>}
      <div className={s.view}>
        {["table","chart"].map((kind,i)=>{
          const label=(i?"Gráfico":"Tabla")+" · "+title
          return <button className={s.icon} key={kind} onClick={()=>toggle(!i)} aria-pressed={i?!table:table} aria-label={label} title={label}><Icon name={kind}/></button>
        })}
      </div>
      {main&&<select aria-label="Agrupar por" value={grain} onChange={e=>group(e.target.value)}><option value="day">Día</option><option value="week">Semana</option><option value="month">Mes</option></select>}
      {large||table?<button className={s.icon} title="Exportar CSV" aria-label={"Exportar CSV · "+title} onClick={()=>saveTable(rows,metric,currency)}><Icon name="download"/></button>:null}
      {!large&&<button className={s.icon} title="Ampliar" aria-label={"Ampliar · "+title} onClick={()=>expand(true)}><Icon name="expand"/></button>}
    </div>
    {table&&rows.length?<Table {...{rows,metric,currency,wide:large}}/>:
      !hasValues||!available?<div className={s.blank}>{!hasValues?"Sin noches vendidas en la selección.":metric==="net"?"Faltan comisiones para calcular el neto.":"No hay importes disponibles para esa moneda."}</div>:
        <Plot key={metric+grain+rows.length} {...{rows,metric,currency,series,comparison,big:large,goal:target}}/>}
  </>
  return <section className={s.chart} aria-label={title} data-main={main}>
    {body(false)}
    {wide&&<Dialog title={title} close={()=>expand(false)} wide>{body(true)}</Dialog>}
  </section>
}
