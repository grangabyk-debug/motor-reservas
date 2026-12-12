"use client"
import{useState,useEffect}from"react"
import Link from"next/link"
import{ADDONS,normalizeQuote,initialPlanQuote,formatMoney,BASE_FEATURES}from"./planQuote.mjs"
import s from"./plan-builder.module.css"

const included=BASE_FEATURES

function Icon({name,size=18}){
 const paths={check:"m5 12 4 4 10-10",arrow:"M4 12h15m-6-6 6 6-6 6",calendar:"M7 3v4m10-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"};
 return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}

export default function PlanBuilder(){
 const [rooms,setRooms]=useState(10),[extras,setExtras]=useState([]),[maxRooms,setMaxRooms]=useState(50);
 useEffect(()=>{const params=new URLSearchParams(window.location.search),draft=initialPlanQuote(params.get("habitaciones"),(params.get("extras")||"").split(","));if(draft){setRooms(draft.rooms);setExtras(draft.extras);setMaxRooms(Math.max(50,draft.rooms))}},[]);
 const q=normalizeQuote(rooms,extras),params=new URLSearchParams({habitaciones:String(rooms),extras:extras.join(",")});
 const selected=ADDONS.filter(a=>extras.includes(a.id));
 return <section className={s.section} id="plan" aria-labelledby="plan-title">
  <header className={s.heading}>
   <div><span className={s.eyebrow}>Armá tu plan</span><h2 id="plan-title">Tu hotel. Tu sistema. <em>Tu precio.</em></h2></div>
   <p>Elegí las habitaciones y las herramientas que necesitás. Pagá solo por lo que usás.</p>
  </header>
  <div className={s.grid}>
   <div className={s.controls}>
    <div className={s.roomBlock}>
     <div className={s.step}><span>Tu alojamiento</span></div>
     <div className={s.label}><label htmlFor="plan-room-count">¿Cuántas habitaciones tenés?</label><output htmlFor="plan-room-count" className={s.roomCount}><b>{rooms}</b><small>hab.</small></output></div>
     <input id="plan-room-count" className={s.range} type="range" aria-label="Cantidad de habitaciones" aria-valuetext={rooms+" habitaciones"} min="1" max={maxRooms} step="1" value={rooms} onChange={e=>setRooms(Number(e.target.value))} style={{"--fill":((rooms-1)/(maxRooms-1)*100)+"%"}}/>
     <div className={s.scale} aria-hidden="true"><span>1</span><span>15</span><span>30</span><span>{maxRooms}</span></div>
    </div>
    <div className={s.toolsBlock}>
     <div className={s.step}><span>Personalizá tu sistema</span></div>
     <h3>Módulos opcionales <small className={s.moduleCount}>{ADDONS.length}</small></h3>
     <p className={s.addonNote}>Explorá las herramientas que podrás sumar a tu plan. Precios mensuales orientativos en ARS, antes de impuestos. Los módulos en desarrollo o validación aún no están disponibles para activación automática.</p>
     <div className={s.addonList}>{ADDONS.map(a=><label className={s.addon} key={a.id}><span className={s.addonCopy}><b>{a.name}</b>{a.status&&<span className={s.addonStatus}>{a.status}</span>}<small>{a.description}</small><span className={s.addonPrice}>{a.monthly===null?"A cotizar":"+$"+formatMoney(a.monthly)+" / mes"}</span></span><span className={s.switchWrap}><input type="checkbox" checked={extras.includes(a.id)} onChange={e=>setExtras(old=>e.target.checked?[...old,a.id]:old.filter(x=>x!==a.id))}/><span className={s.switchTrack} aria-hidden="true"/></span></label>)}</div>
    </div>
   </div>
   <aside className={s.summary} aria-label="Resumen del plan">
    <div className={s.summaryTop}><span className={s.eyebrow}>Tu plan personalizado</span><span className={s.planTag}>Base</span></div>
    <h3>Habitación Llena</h3>
    <div className={s.priceBox} aria-live="polite">
     <span className={s.priceLabel}>{q.base===null?"Cotización personalizada":q.pending.length?"Subtotal mensual estimado":selected.length?"Total mensual estimado":"Abono mensual base"}</span>
     <div className={s.price}>{q.subtotal===null?"A medida":"$"+formatMoney(q.subtotal)}{q.base!==null&&<small>ARS / mes</small>}</div>
     <p>{rooms} habitaciones · 14 días de prueba previa aprobación</p>
     {selected.length>0&&<div className={s.extras}>
       <div className={s.extraRow}><span>Plan base</span><b>{q.base===null?"A medida":"$"+formatMoney(q.base)}</b></div>
       {selected.map(a=><div className={s.extraRow} key={a.id}><span>{a.name}</span><b>{a.monthly===null?"A cotizar":"+$"+formatMoney(a.monthly)}</b></div>)}
       {q.pending.length>0&&<small>El importe mostrado no incluye los módulos pendientes de cotización.</small>}{selected.some(a=>a.status)&&<small>Los adicionales en desarrollo o validación se muestran para estimar tu futuro plan. Su disponibilidad debe confirmarse antes de activar o cobrar.</small>}
     </div>}
    </div>
    <div className={s.includedTitle}>Incluido en el plan Base</div>
    <div className={s.included}>{included.map(([name,copy])=><div key={name}><span className={s.check}><Icon name="check" size={13}/></span><span><b>{name}</b><small>{copy}</small></span></div>)}</div>
    <div className={s.actions}><Link className={s.primary} href={"/registro?"+params.toString()}>Solicitar mi plan <Icon name="arrow"/></Link><Link className={s.secondary} href={"/registro?"+params.toString()+"&asesoria=1"}><Icon name="calendar" size={16}/> Agendar una videollamada</Link></div>
    <p className={s.fine}>Simulación orientativa en ARS, antes de impuestos aplicables. Activación y precio final sujetos a confirmación. Sin cobro al solicitar.</p>
   </aside>
  </div>
 </section>
}
