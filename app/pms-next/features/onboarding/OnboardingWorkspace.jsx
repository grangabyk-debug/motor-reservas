"use client"
import {useEffect,useRef,useState} from "react"
import {localLink} from "../../../../lib/propertyPaths.mjs"
import {confirmSetupTeam} from "./setupData"
import {setupChecklist,setupProgress} from "./setupProgress.mjs"
import {stageProgress} from "./setupCalendar.mjs"
import useSetupReview from "./useSetupReview"
import InitialRateSetup from "./InitialRateSetup"
import ImportCenter from "./ImportCenter"
import s from "./onboarding.module.css"
import controls from"../../components/system/pmsAction.module.css"

function href(item){
 const q=new URLSearchParams()
 if(item.tab){q.set("settings_tab",item.tab);q.set("setup","1")}
 if(item.section)q.set("rooms_section",item.section)
 return localLink(item.view,q.toString())
}
export default function OnboardingWorkspace({propertyId,property,onNavigate,active=true}){
 const {data,loading,error,load}=useSetupReview(propertyId,active)
 const [choice,choose]=useState(null),[importOpen,setImportOpen]=useState(false)
 const [teamOpen,setTeamOpen]=useState(false),[teamBusy,setTeamBusy]=useState(false),[teamError,setTeamError]=useState("")
 const [ratesOpen,setRatesOpen]=useState(false),rateRef=useRef(null)
 const canManage=["owner","manager"].includes(property?.role)
 const checks=setupChecklist(data||{}),{done,total,pct}=setupProgress(checks)
 const groups=stageProgress(checks),first=groups.findIndex(g=>!g.done)
 const selected=choice??(first<0?groups.length-1:first),stage=groups[selected]
 const verified=!!data?.coverage&&!error&&!loading,finished=verified&&first<0
 const readyRates=groups.slice(0,3).every(g=>g.done)
 const canExtend=readyRates&&canManage&&data?.coverage&&!data.coverage.complete
 useEffect(()=>{
   if(!active)return
   choose(null)
   if(new URLSearchParams(window.location.search).get("import")==="1")setImportOpen(true)
 },[active,propertyId])
 function open(item){
   if(item.id==="rates"&&canExtend){
     setRatesOpen(true)
     requestAnimationFrame(()=>rateRef.current?.scrollIntoView({block:"nearest",behavior:"smooth"}))
   }else if(item.id==="team"&&canManage&&!item.done)setTeamOpen(true)
   else if(item.view==="settings")location.assign(href(item))
   else onNavigate(item.view)
 }
 async function confirmTeam(){
   if(teamBusy)return
   setTeamBusy(true);setTeamError("")
   try{await confirmSetupTeam(propertyId);setTeamOpen(false);choose(null);await load()}
   catch(e){setTeamError(e?.message||"No se pudo confirmar.")}
   finally{setTeamBusy(false)}
 }
 return <section className={s.page}>
   <header className={s.progress}>
    <div className={s.ring} style={{"--progress":data?.coverage?pct+"%":"0%"}}><b>{data?.coverage?pct+"%":"…"}</b></div>
    <div className={s.progressText}>
      <h2>{finished?"Tu hotel está listo":"Prepará tu hotel"}</h2>
      <div className={s.summary} aria-live="polite">{loading?(data?"Actualizando tarifas y disponibilidad…":"Consultando los datos del hotel…"):error?"Revisión pendiente":done+" de "+total+" tareas completadas"}</div>
      <progress value={data?.coverage?done:undefined} max={total} aria-label="Progreso de puesta en marcha"/>
    </div>
    {finished&&<button className={s.primary} onClick={()=>onNavigate("dashboard")}>Ir al PMS</button>}
    <button type="button" className={s.iconButton} onClick={load} aria-label="Actualizar progreso" title="Actualizar progreso" disabled={loading}>↻</button>
   </header>
   {error&&<div role="alert" className={s.panel}>{error} <button className={controls.secondary} onClick={load}>Reintentar</button></div>}
   <div className={s.layout}>
    <nav className={s.rail} aria-label="Etapas de configuración">{groups.map((g,i)=>{
     const known=data&&(i!==3||verified)
     return <button key={g.title} className={s.stage} aria-current={selected===i?"step":undefined} data-done={!!known&&g.done} onClick={()=>choose(i)}>
       <span className={s.marker}>{known&&g.done?"✓":i+1}</span>
       <span><span className={s.wide}>{g.title}</span><span className={s.short}>{["Hotel","Fiscal","Tipos","Tarifas","Equipo"][i]}</span><small>{!known?loading?"Revisando…":"Sin verificar":g.done?"Completado":i===first?"Próximo paso":"Pendiente"}</small></span>
     </button>
    })}</nav>
    <section className={s.detail}>
     <div className={s.intro}><small>Etapa {selected+1} de {groups.length}</small><h2>{stage.title}</h2><p>{stage.hint}</p></div>
     {stage.items.map(item=>{
       const rate=item.id==="rates",ownerOnly=item.id==="taxes"&&property?.role!=="owner"
       const known=data&&(!rate||verified),blocked=rate&&(!verified||!readyRates)
       const current=known&&item===stage.items.find(x=>!x.done)&&!blocked&&!ownerOnly
       return <article key={item.id} className={s.step} data-current={!!current} data-done={!!known&&item.done}>
        <div className={s.stepText}><b>{item.title}</b><small>{ownerOnly?"Solo el propietario puede confirmar impuestos":!known?loading?"Verificando…":"Revisión pendiente":rate&&!readyRates?"Completá las tres primeras etapas":item.suggested?"Falta confirmar los valores sugeridos":item.detail}</small></div>
        <button className={current?s.primary:s.secondary} onClick={()=>open(item)} disabled={blocked||ownerOnly||(!data&&item.id==="team")}>
          {rate&&item.done&&canExtend?"Ampliar calendario":item.done?"Revisar":ownerOnly?"Propietario":blocked?"Pendiente":item.action}
        </button>
       </article>
     })}
     {selected===4&&teamOpen&&canManage&&data&&<section className={s.panel}><p>{data.members.length} accesos configurados. Podés sumar personas más adelante.</p>
       <div className={s.actions}><button className={s.secondary} onClick={()=>onNavigate("staff")}>Ver equipo</button>
       <button className={s.primary} disabled={teamBusy} onClick={confirmTeam}>{teamBusy?"Guardando…":"Confirmar equipo"}</button></div>
       {teamError&&<p role="alert">{teamError}</p>}</section>}
     <footer className={s.footer}>
       <button className={s.secondary} onClick={()=>onNavigate("dashboard")}>Continuar más tarde</button>
       {selected<groups.length-1?<button className={s.secondary} onClick={()=>choose(selected+1)}>Siguiente etapa →</button>:<button className={s.primary} disabled={!finished} onClick={()=>onNavigate("dashboard")}>Finalizar puesta en marcha</button>}
     </footer>
    </section>
   </div>
   {ratesOpen&&canExtend&&<div ref={rateRef} className={s.anchor}><InitialRateSetup propertyId={propertyId} data={data} onRefresh={load}/></div>}
   {canManage&&<section className={s.panel}>
    <div className={s.extras}><div><h2>¿Venís de otro PMS?</h2><p>Podés importar las reservas futuras desde un archivo CSV.</p></div>
    <button className={controls.secondary} disabled={!data} aria-expanded={importOpen} onClick={()=>setImportOpen(v=>!v)}>{importOpen?"Cerrar importador":"Importar reservas"}</button></div>
    {importOpen&&data&&<ImportCenter key={propertyId} propertyId={propertyId} canManage={canManage} currency={data.settings?.preferences?.currency||"ARS"} onImported={load}/>}
   </section>}
   {canManage&&readyRates&&<section className={s.panel}><div className={s.extras}><div><h2>Planes y promociones</h2><p>Opcional · Configurá descuentos, convenios y políticas especiales.</p></div><a className={s.secondary} href={localLink("rates","rates_tab=plans")}>Configurar planes</a></div></section>}
 </section>
}
