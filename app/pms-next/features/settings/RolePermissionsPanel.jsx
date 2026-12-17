"use client"
import{SaveChanges,usePendingChanges,useDraftChanges,confirmLeave,confirmDiscard}from"../../core/SaveChanges"
import{changed}from"../../core/editState.mjs"

import{useMemo,useState}from"react"
import{MANAGEMENT_NAV,OPERATIONS_NAV,PRIMARY_NAV,ROLE_VIEWS}from"../../core/navigation"
import s from"./role-permissions.module.css"
import{basePermissionGroups,isPublicLaunchView}from"../../core/publicLaunchMenu.mjs"

const ROLE_LABELS={admin:"Administrador",reception:"Recepción",night_audit:"Auditoría nocturna",housekeeping:"Housekeeping",maintenance:"Mantenimiento",revenue:"Revenue",member:"Equipo"}
const EDITABLE_ROLES=Object.keys(ROLE_LABELS).filter(role=>!["maintenance","revenue"].includes(role))
const GROUPS=basePermissionGroups()
const LOCKED=new Set(["dashboard","help","support"])
const displayedViews=new Set(GROUPS.flatMap(group=>group.items.map(item=>item.id)))
const ACTION_GROUPS=[
  {label:"Cobros",items:[{id:"payments.create_request",label:"Crear link de cobro"},{id:"payments.verify_request",label:"Verificar y conciliar"}]},
  {label:"Plataforma",items:[{id:"api.manage_keys",label:"Administrar claves API"}]},
  {label:"Equipo",items:[{id:"staff.invite",label:"Invitar usuarios"}]},
]
const ALL_ACTIONS=ACTION_GROUPS.flatMap(group=>group.items)
const DEFAULT_ACTIONS={admin:new Set(ALL_ACTIONS.map(item=>item.id)),reception:new Set(["payments.create_request","payments.verify_request"]),night_audit:new Set(["payments.create_request","payments.verify_request"]),housekeeping:new Set(),maintenance:new Set(),revenue:new Set(),member:new Set()}
function initialMatrix(value){return Object.fromEntries(EDITABLE_ROLES.map(role=>[role,[...new Set(Array.isArray(value?.[role])?[...LOCKED,...value[role]]:[...LOCKED,...(ROLE_VIEWS[role]||[])])]]))}
function initialActions(value){return Object.fromEntries(EDITABLE_ROLES.map(role=>[role,Object.fromEntries(ALL_ACTIONS.map(item=>{const explicit=value?.__actions?.[role]?.[item.id];return[item.id,typeof explicit==="boolean"?explicit:DEFAULT_ACTIONS[role]?.has(item.id)||false]}))]))}
function initialMode(){if(typeof window==="undefined")return"modules";return new URL(window.location.href).searchParams.get("permissions_mode")==="actions"?"actions":"modules"}

export default function RolePermissionsPanel({value,onSave,saving=false,canManage=true}){
  const[matrix,setMatrix]=useState(()=>initialMatrix(value)),[actions,setActions]=useState(()=>initialActions(value)),[activeRole,setActiveRole]=useState("reception"),[mode,setMode]=useState(initialMode),[search,setSearch]=useState("")
  const dirty=canManage&&(changed(matrix,initialMatrix(value))||changed(actions,initialActions(value)));usePendingChanges("settings",dirty,()=>{setMatrix(initialMatrix(value));setActions(initialActions(value))});
  const current=useMemo(()=>new Set(activeRole==="admin"?displayedViews:matrix[activeRole]||[]),[matrix,activeRole]),currentActions=actions[activeRole]||{}
  const patch=(view,checked)=>setMatrix(prev=>{const next=new Set(prev[activeRole]||[]);checked?next.add(view):next.delete(view);LOCKED.forEach(id=>next.add(id));return{...prev,[activeRole]:[...next]}})
  const patchAction=(id,checked)=>setActions(prev=>({...prev,[activeRole]:{...(prev[activeRole]||{}),[id]:checked}}))
  const selectGroup=items=>setMatrix(prev=>({...prev,[activeRole]:[...new Set([...(prev[activeRole]||[]),...items.map(item=>item.id),...LOCKED])]}))
  const clearRole=()=>setMatrix(prev=>({...prev,[activeRole]:[...LOCKED,"support"]}))
  const chooseMode=next=>{setMode(next);if(typeof window!=="undefined"){const url=new URL(window.location.href);if(next==="actions")url.searchParams.set("permissions_mode","actions");else url.searchParams.delete("permissions_mode");window.history.replaceState(window.history.state,"",url)}}
  const save=()=>dirty&&!saving&&onSave?.({...value,...Object.fromEntries(Object.entries(matrix).map(([role,views])=>[role,role==="admin"?(value?.admin||ROLE_VIEWS.admin):[...new Set([...views.filter(isPublicLaunchView),...(Array.isArray(value?.[role])?value[role].filter(id=>!isPublicLaunchView(id)):[])])].filter(id=>id!=="dashboard")])),__actions:{...(value?.__actions||{}),...Object.fromEntries(Object.entries(actions).map(([role,entries])=>[role,{...(value?.__actions?.[role]||{}),"staff.invite":entries["staff.invite"]}]))}})

  return <div className={s.layout}>
    <aside className={s.roles}><header><h2>Perfiles del equipo</h2><p>Elegí un rol para configurar sus accesos.</p></header><input aria-label="Buscar rol" placeholder="Buscar perfil…" value={search} onChange={e=>setSearch(e.target.value)} style={{width:"100%",padding:9,border:"1px solid var(--line)",borderRadius:8,background:"var(--panelSolid)",color:"var(--text)",marginBottom:8}}/><div className={s.roleList}>{EDITABLE_ROLES.filter(role=>ROLE_LABELS[role].normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().includes(search.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim())).map(role=><button type="button" key={role} className={activeRole===role?s.active:""} onClick={()=>setActiveRole(role)}><b>{ROLE_LABELS[role]}</b><small>{role==="admin"?displayedViews.size:(matrix[role]||[]).filter(id=>displayedViews.has(id)).length} secciones</small></button>)}</div><div className={s.locked}><b>Propietario y Gerencia</b><span>Acceso completo a los módulos contratados. Administrador también tiene acceso completo a las secciones disponibles.</span></div></aside>
    <section className={s.matrix}><header><div><h2>{ROLE_LABELS[activeRole]}</h2><p className={s.modeHint}>{mode==="modules"?"Secciones que puede utilizar este perfil.":"Acciones específicas que puede realizar."}</p><div className={s.modeTabs} data-hl-tabs="compact" aria-label="Tipo de permiso"><button type="button" className={mode==="modules"?s.selected:""} aria-pressed={mode==="modules"} onClick={()=>chooseMode("modules")}>Módulos</button><button type="button" className={mode==="actions"?s.selected:""} aria-pressed={mode==="actions"} onClick={()=>chooseMode("actions")}>Acciones</button></div></div>{canManage&&<div className={s.actions}>{mode==="modules"&&activeRole!=="admin"?<button type="button" onClick={clearRole}>Acceso mínimo</button>:null}<SaveChanges className={s.primary} dirty={dirty} busy={saving} onClick={save} label="Guardar permisos"/></div>}</header>
      {!canManage&&<div className={s.notice}>Sólo Propietario o Gerencia pueden modificar permisos.</div>}
      {mode==="modules"?<div className={s.groups}>{GROUPS.map(group=><article key={group.label}><div className={s.groupHead}><div><b>{group.label}</b><small>{group.items.filter(item=>current.has(item.id)).length}/{group.items.length}</small></div>{canManage&&activeRole!=="admin"&&<button type="button" onClick={()=>selectGroup(group.items)}>Activar grupo</button>}</div><div className={s.moduleGrid}>{group.items.map(item=>{const locked=LOCKED.has(item.id)||activeRole==="admin";return <label key={item.id} className={`${s.module} ${current.has(item.id)?s.enabled:""}`}><span><b>{item.label}</b><small>{locked?"Siempre visible":current.has(item.id)?"Visible":"Oculto"}</small></span><input type="checkbox" checked={current.has(item.id)} disabled={!canManage||locked} onChange={e=>patch(item.id,e.target.checked)}/><i/></label>})}</div></article>)}</div>:<div className={s.actionGroups}>{ACTION_GROUPS.filter(group=>group.label==="Equipo").map(group=><article key={group.label}><div className={s.actionTitle}><b>{group.label}</b></div><div className={s.actionGrid}>{group.items.map(item=>{const enabled=Boolean(currentActions[item.id]);return <label key={item.id} className={`${s.actionCard} ${enabled?s.enabled:""}`}><span><b>{item.label}</b><small>{enabled?"Permitido":"Bloqueado"}</small></span><input type="checkbox" checked={enabled} disabled={!canManage} onChange={e=>patchAction(item.id,e.target.checked)}/><i/></label>})}</div></article>)}</div>}
    </section>
  </div>
}
