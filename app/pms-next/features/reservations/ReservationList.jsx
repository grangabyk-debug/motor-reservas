"use client"
import{useEffect,useMemo,useState}from"react"
import{QuickFilters,FilterDrawer,ColumnsDrawer}from"./ReservationTableControls"
import{listColumns,columnValue,sortListRows,hasCriterion}from"./reservationTableModel.mjs"
import ReservationTagDrawer,{TagBadge}from"./ReservationTagDrawer"
import ReservationExportWizard from"./ReservationExportWizard"
import GuestAttentionPanel from"./GuestAttentionPanel"
import GuestDuplicateWatch from"./GuestDuplicateWatch"
import ReservationDuplicateWatch from"./ReservationDuplicateWatch"
import{folders,listActions,stateLabel}from"./reservationListPresentation.mjs"
import s from"./reservationList.module.css"
const fmtDate=value=>value?new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date(value+"T12:00:00")):"—"
const paymentLabel=value=>value==="paid"?"Pagado":value==="pending"?"Parcial":"Pendiente"
function Icon({name,size=16}){const paths={search:"m21 21-4.3-4.3 M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0",filter:"M4 7h16M7 12h10m-7 5h4",record:"M6 3h9l4 4v14H6zM15 3v5h4M9 12h7m-7 4h7",in:"M4 12h12m-5-5 5 5-5 5M19 4h2v16h-2",out:"M20 12H8m5-5-5 5 5 5M5 4H3v16h2",noshow:"M5 19 19 5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",cancel:"M7 7l10 10M17 7 7 17M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",restore:"M3 10a9 9 0 1 1 2 8M3 3v7h7",clear:"m6 6 12 12M18 6 6 18"};return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>}
function Action({label,icon,onClick,disabled,tone="",children}){return <button type="button" className={s.action} data-tone={tone} data-icon={icon} title={label} aria-label={label} onClick={onClick} disabled={disabled}><Icon name={icon}/>{children}</button>}
function Cell({item,col,onOpen,onTag,canTag}){
 const v=columnValue(item,col)
 if(col==="tags")return <div className={s.tagCell}>{(item.tags||[]).map(t=><TagBadge key={t.id} tag={t}/>)}{canTag&&<button type="button" className={s.tagAdd} aria-label={"Etiquetas de reserva "+(item.numero_reserva||item.id)} onClick={()=>onTag(item)}>＋</button>}{!item.tags?.length&&!canTag&&"—"}</div>
 if(col==="guest")return <div className={s.guestCell}><button type="button" className={s.guest} onClick={()=>onOpen(item)}>{v||"Sin nombre"}</button>{canTag&&<button type="button" className={s.guestTagLink} aria-label={"Gestionar etiquetas de "+(item.numero_reserva||item.id)} onClick={()=>onTag(item)}>+ Etiqueta{item.tags?.length?" ("+item.tags.length+")":""}</button>}</div>
 if(col==="number")return <button type="button" className={s.guest} onClick={()=>onOpen(item)}>{v||"Sin nombre"}</button>
 if(col==="status")return <span className={s.dotStatus} data-status={v}><i/>{stateLabel(item)||"—"}</span>
 if(col==="payment")return <span className={s.payment} data-payment={v}>{paymentLabel(v)}</span>
 if(["arrival","departure","booked"].includes(col))return <span className={s.date}>{fmtDate(v)}</span>
 if(col==="total"||col==="balance")return <span className={s.date}>{item.moneda||"—"} {Number(v).toLocaleString("es-AR",{minimumFractionDigits:2,maximumFractionDigits:2})}</span>
 return <span>{v===0?0:v||"—"}</span>
}
export default function ReservationList({tagging,favorites=[],setFavorites,canExport=false,propertyId,mode,setMode,modeTitle,modeCounts,query,setQuery,filterOpen,setFilterOpen,visible,data,saving,onOpen,onCheckin,onCheckout,onNoShow,onCancel,onRestore,tableFilters,setTableFilters,tableColumns,setTableColumns,tableSort,setTableSort,tablePage,setTablePage,tablePageSize,setTablePageSize,allItems}){
 const [columnsOpen,setColumnsOpen]=useState(false),[exportOpen,setExportOpen]=useState(false),[selectedIds,setSelectedIds]=useState([]),[tagOpen,setTagOpen]=useState(null),[tagIds,setTagIds]=useState([])
 const rows=useMemo(()=>sortListRows(visible,tableSort.key,tableSort.direction),[visible,tableSort])
 const maxPage=Math.max(1,Math.ceil(rows.length/tablePageSize)),page=Math.min(tablePage,maxPage),offset=(page-1)*tablePageSize,pageRows=rows.slice(offset,offset+tablePageSize)
 const canTag=tagging.permissions.assign&&!tagging.loading&&!tagging.error&&!data.loading&&!data.hasMore
 const canManage=tagging.permissions.manage&&!tagging.loading&&!tagging.error
 const pageIds=pageRows.map(r=>String(r.id)),allPage=pageIds.length>0&&pageIds.every(id=>selectedIds.includes(id))
 useEffect(()=>{const allowed=new Set(visible.map(r=>String(r.id)));setSelectedIds(old=>{const next=old.filter(id=>allowed.has(id));return next.length===old.length?old:next})},[visible])
 function toggle(id){setSelectedIds(old=>old.includes(id)?old.filter(x=>x!==id):old.length<500?[...old,id]:old)}
 function togglePage(){setSelectedIds(old=>allPage?old.filter(id=>!pageIds.includes(id)):[...new Set([...old,...pageIds])].slice(0,500))}
 function openTags(ids,mode){setTagIds(ids);setTagOpen(mode)}
 const filters=tableFilters.enabled.filter(k=>hasCriterion(k,tableFilters.values[k])).length
 useEffect(()=>{if(tablePage>maxPage)setTablePage(maxPage)},[tablePage,maxPage,setTablePage])
 const apply=config=>{setTableFilters(config);setTablePage(1)}
 const sort=key=>{setTableSort(old=>({key,direction:old.key===key&&old.direction==="asc"?"desc":"asc"}));setTablePage(1)}
 return <section className={s.page} aria-label="Listado de reservas">
 <GuestAttentionPanel propertyId={propertyId} listTitle={modeTitle}/>
 <GuestDuplicateWatch propertyId={propertyId}/><ReservationDuplicateWatch propertyId={propertyId}/>
 <div className={s.listPanel}>
 <div className={s.toolbar} data-hl-filterbar>
 <div className={s.controls}><label className={s.search}><Icon name="search"/><input aria-label="Buscar por huésped, email, teléfono, reserva o habitación" value={query} onChange={e=>{setQuery(e.target.value);setTablePage(1)}} placeholder="Huésped, email, teléfono o reserva"/>{query&&<button type="button" className={s.clear} aria-label="Limpiar búsqueda" onClick={()=>{setQuery("");setTablePage(1)}}><Icon name="clear" size={14}/></button>}</label>
 <button type="button" className={s.control} aria-expanded={filterOpen} data-active={filters>0||filterOpen} onClick={()=>setFilterOpen(true)}><Icon name="filter"/>Filtros{filters>0&&<span className={s.count}>{filters}</span>}</button></div>
 <div className={s.toolbarActions}>{canManage&&<button type="button" className={s.control} onClick={()=>openTags([],"manage")}>Etiquetas</button>}{canExport&&<button type="button" className={s.control} disabled={data.loading||data.hasMore} onClick={()=>setExportOpen(true)}>Exportar Excel</button>}<button type="button" className={s.control} onClick={()=>setColumnsOpen(true)} aria-label="Personalizar columnas">▥ Columnas</button></div></div>
 <div className={s.listCount}><b>{rows.length} {rows.length===1?"reserva":"reservas"}</b><span>{data.loading?"Consultando historial…":data.hasMore?"Historial no verificado · reintentar":"Historial completo de la propiedad"}</span></div>
 <div className={s.folders} data-hl-tabs="compact" role="group" aria-label="Estado de reservas">{[["all","Todas"],...folders].map(([id,label])=><button key={id} type="button" aria-pressed={mode===id} onClick={()=>{setMode(id);setTablePage(1)}} className={s.folder}><span>{label}</span><span className={s.count}>{modeCounts[id]}</span></button>)}</div>
 <QuickFilters config={tableFilters} items={allItems} onChange={apply}/>
 {tagging.error&&<div role="alert" className={s.error}>No se pudieron cargar las etiquetas. <button type="button" onClick={()=>tagging.load().catch(()=>{})}>Reintentar</button></div>}
 {canTag&&selectedIds.length>0&&<div className={s.bulkBar}><b>{selectedIds.length} seleccionadas (máx. 500)</b><button type="button" className={s.control} onClick={()=>openTags(selectedIds,"assign")}>Añadir etiquetas</button><button type="button" className={s.control} onClick={()=>setSelectedIds([])}>Limpiar selección</button></div>}
 {data.error&&<div role="alert" className={s.error}>{data.error}</div>}
 <div className={s.tableWrap} tabIndex={0} aria-label="Tabla de reservas; desplazable horizontalmente"><table className={s.table}><thead><tr>{tagging.permissions.assign&&<th scope="col"><input type="checkbox" aria-label="Seleccionar reservas de esta página" disabled={!canTag||!pageIds.length} checked={allPage} onChange={togglePage}/></th>}{tableColumns.map(col=><th key={col} scope="col" aria-sort={tableSort.key===col?(tableSort.direction==="asc"?"ascending":"descending"):"none"}><button className={s.sortHeading} type="button" onClick={()=>sort(col)}>{listColumns.find(c=>c[0]===col)?.[1]} <span aria-hidden="true">{tableSort.key===col?(tableSort.direction==="asc"?"↑":"↓"):"↕"}</span></button></th>)}<th scope="col" className={s.actionHeading}>Acciones</th></tr></thead><tbody>{pageRows.map(item=>{const a=listActions(item,item.no_show?"noshow":item.estado==="cancelada"?"trash":"active"),busy=saving===String(item.id);return <tr key={item.id}>{tagging.permissions.assign&&<td><input type="checkbox" aria-label={"Seleccionar reserva "+(item.numero_reserva||item.id)} disabled={!canTag||(!selectedIds.includes(String(item.id))&&selectedIds.length>=500)} checked={selectedIds.includes(String(item.id))} onChange={()=>toggle(String(item.id))}/></td>}{tableColumns.map(col=><td key={col}><Cell item={item} col={col} onOpen={onOpen} canTag={canTag} onTag={item=>openTags([String(item.id)],"assign")}/></td>)}<td><div className={s.actions}><div className={s.primarySlot}>{a.primary?<Action label={a.primary==="checkout"?"Realizar check-out":"Realizar check-in"} icon={a.primary==="checkout"?"out":"in"} tone={a.primary} disabled={busy} onClick={()=>a.primary==="checkout"?onCheckout(item):onCheckin(item)}>{a.primary==="checkout"?"Check-out":"Check-in"}</Action>:a.restore?<Action label="Restaurar reserva" icon="restore" tone="restore" disabled={busy} onClick={()=>onRestore(item)}>Restaurar</Action>:a.noShow&&item.no_show?<Action label="Reabrir No Show" icon="restore" tone="restore" disabled={busy} onClick={()=>onNoShow(item)}>Reabrir</Action>:null}</div><Action label="Abrir ficha completa" icon="record" onClick={()=>onOpen(item)}/>{a.noShow&&!item.no_show&&<Action label="Marcar No Show" icon="noshow" disabled={busy} onClick={()=>onNoShow(item)}/>} {a.cancel&&<Action label="Cancelar reserva" icon="cancel" tone="danger" disabled={busy} onClick={()=>onCancel(item)}/>}</div></td></tr>})}</tbody></table>{data.loading?<div className={s.empty} role="status">Cargando reservas…</div>:!rows.length&&<div className={s.empty}>{data.hasMore?"No se pudo verificar todo el historial. Reintentá la consulta.":"No hay reservas que coincidan con esta vista."}</div>}</div>
 <footer className={s.footer}><span>Mostrando {rows.length?offset+1:0}–{Math.min(offset+tablePageSize,rows.length)} de {rows.length}{data.hasMore?" coincidencias cargadas":""}</span><div className={s.pagination}><label>Por página <select value={tablePageSize} onChange={e=>{setTablePageSize(Number(e.target.value));setTablePage(1)}}>{[10,25,50,100].map(n=><option key={n}>{n}</option>)}</select></label><button type="button" disabled={page===1} aria-label="Página anterior" onClick={()=>setTablePage(page-1)}>‹</button><span>{page} / {maxPage}</span><button type="button" disabled={page===maxPage} aria-label="Página siguiente" onClick={()=>setTablePage(page+1)}>›</button>{data.hasMore&&<button type="button" className={s.control} disabled={data.loading||data.loadingMore} onClick={data.loadMore}>{data.loading||data.loadingMore?"Cargando…":"Reintentar historial"}</button>}</div></footer></div>
 {filterOpen&&<FilterDrawer config={tableFilters} items={allItems} onCancel={()=>setFilterOpen(false)} onApply={config=>{apply(config);setFilterOpen(false)}}/>}
 {tagOpen&&<ReservationTagDrawer tagging={tagging} favorites={favorites} setFavorites={setFavorites} ids={tagIds} items={allItems} initialMode={tagOpen} onClose={()=>setTagOpen(null)} onCompleted={failed=>{setTagIds(failed);setSelectedIds(failed)}}/>}
 {canExport&&exportOpen&&!data.loading&&!data.hasMore&&<ReservationExportWizard propertyId={propertyId} tagsReady={tagging.permissions.view&&!tagging.loading&&!tagging.error} items={allItems} onClose={()=>setExportOpen(false)}/>}
 {columnsOpen&&<ColumnsDrawer columns={tableColumns} onCancel={()=>setColumnsOpen(false)} onApply={columns=>{setTableColumns(columns);setColumnsOpen(false)}}/>}
 </section>
}
