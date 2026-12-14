"use client"
import{useEffect,useId,useRef,useState}from"react"
import{ADDONS,MODULE_GROUPS,formatMoney}from"../../../marketing/planQuote.mjs"
import{ADDON_DETAILS}from"../../../marketing/addonDetails.mjs"
import PmsIcon from"../../components/shell/PmsIcons"
import s from"./addonExplorer.module.css"

const icons={ia:"activity",distribution:"link",revenue:"rates",operations:"wrench",commercial:"team",administration:"cash"}
const price=a=>a.monthly===null?"A cotizar":"$"+formatMoney(a.monthly)
export default function AddonExplorer({modules,onSupport}){
 const [group,setGroup]=useState("all"),[selected,setSelected]=useState(null)
 const dialog=useRef(null),trigger=useRef(null),titleId=useId()
 const current=MODULE_GROUPS.find(g=>g.id===group)
 const items=ADDONS.filter(a=>!current||current.ids.includes(a.id))
 const count=ADDONS.filter(a=>modules?.[a.id]===true).length
 useEffect(()=>{if(selected&&dialog.current&&!dialog.current.open)dialog.current.showModal()},[selected])
 function open(item,event){trigger.current=event.currentTarget;setSelected(item)}
 function close(){dialog.current?.close();setSelected(null)}
 function closed(){setSelected(null);requestAnimationFrame(()=>trigger.current?.isConnected&&trigger.current.focus())}
 function support(){close();onSupport?.()}
 return <section className={s.explorer} aria-label="Catálogo de módulos adicionales">
  <header className={s.hero}><div><small>AMPLIÁ TU PMS</small><h2>Tu hotel. Tus herramientas.</h2><p>Elegí los módulos que se adaptan a tu operación. El plan básico permanece siempre incluido.</p></div><div className={s.heroCount}><strong>{modules?count:"—"}<span> / {ADDONS.length}</span></strong><small>Módulos habilitados</small></div></header>
  <div className={s.layout}>
   <nav className={s.categories} aria-label="Categorías de módulos"><small>EXPLORÁ EL CATÁLOGO</small><button type="button" aria-pressed={group==="all"} onClick={()=>setGroup("all")}><PmsIcon name="grid"/><span>Todos los módulos<small>{ADDONS.length} herramientas</small></span></button>{MODULE_GROUPS.map(g=><button key={g.id} type="button" aria-pressed={group===g.id} onClick={()=>setGroup(g.id)}><PmsIcon name={icons[g.id]}/><span>{g.name}<small>{g.ids.length} módulos</small></span></button>)}</nav>
   <div className={s.content}><div className={s.intro}><div><h3>{current?.name||"Módulos adicionales"}</h3><p>{current?.copy||"Herramientas para crecer a tu ritmo."}</p></div><small>{items.length} módulos</small></div><p className={s.note}>Precios mensuales orientativos en ARS, antes de impuestos aplicables. Disponibilidad y condiciones a confirmar; consultar no genera cargos.</p>
    <div className={s.cards}>{items.map(a=>{const g=MODULE_GROUPS.find(g=>g.ids.includes(a.id)),detail=ADDON_DETAILS[a.id],enabled=modules?.[a.id]===true;return <article key={a.id} className={s.card}><div className={s.cardTop}><span className={s.glyph}><PmsIcon name={icons[g?.id]||"services"} size={20}/></span><button type="button" className={s.info} aria-label={"Información sobre "+a.name} onClick={e=>open(a,e)}><PmsIcon name="help" size={19}/></button></div><h4>{a.name}</h4><p>{a.description}</p><div className={s.price}><strong>{price(a)}</strong>{a.monthly!==null&&<span>ARS / mes</span>}</div><ul>{detail.features.map(feature=><li key={feature}><span aria-hidden="true">✓</span>{feature}</li>)}</ul><div className={s.actions}>{enabled?<span className={s.active}>✓ Acceso habilitado</span>:onSupport?<button type="button" className={s.primary} onClick={e=>open(a,e)}>Consultar activación</button>:<button type="button" className={s.primary} onClick={e=>open(a,e)}>Ver condiciones</button>}<button type="button" className={s.secondary} onClick={e=>open(a,e)}>Más info</button></div></article>})}</div>
   </div>
  </div>
  <dialog ref={dialog} className={s.dialog} aria-labelledby={titleId} onClose={closed} onClick={e=>{if(e.target===e.currentTarget)close()}}>{selected&&<div className={s.dialogBody}><div className={s.dialogHead}><span className={s.glyph}><PmsIcon name={icons[MODULE_GROUPS.find(g=>g.ids.includes(selected.id))?.id]||"services"} size={22}/></span><button type="button" className={s.info} aria-label="Cerrar información" onClick={close} autoFocus>×</button></div><h3 id={titleId}>{selected.name}</h3><p>{selected.description}</p><div className={s.price}><strong>{price(selected)}</strong>{selected.monthly!==null&&<span>ARS / mes</span>}</div><h4>Qué contempla el módulo</h4><ul>{ADDON_DETAILS[selected.id].features.map(f=><li key={f}><span aria-hidden="true">✓</span>{f}</li>)}</ul><h4>Configuración y requisitos</h4><p>{ADDON_DETAILS[selected.id].setup}</p><p className={s.note}>{modules?.[selected.id]===true?"Tu propiedad ya tiene acceso a este módulo. La configuración puede requerir pasos adicionales.":"La disponibilidad y el importe definitivo deben confirmarse antes de activar. No se realiza ningún cobro desde esta consulta."}</p><div className={s.dialogActions}><button type="button" className={s.secondary} onClick={close}>Cerrar</button>{onSupport&&<button type="button" className={s.primary} onClick={support}>Ir a soporte</button>}</div></div>}</dialog>
 </section>
}
