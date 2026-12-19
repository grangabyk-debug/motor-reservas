"use client"

import{useCallback,useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import usePmsAutoRefresh from"../../core/usePmsAutoRefresh"
import{downloadXlsx,printSheet}from"./reportDocumentExport"
import useReportColumnDrag from"./useReportColumnDrag"
import useReportViewport from"./useReportViewport"
import {breakfastExtras,breakfastPlan,breakfastCount,breakfastTotals} from "./breakfast.mjs"
import ArrivalCards from "../reception/ArrivalCards"
import ShiftTools from "./ShiftTools"
import {localDay} from "./reportCenterModel.mjs"
import MealSummary from "./MealSummary"
import s from"./receptionReports.module.css"

const dateKey=date=>date.toLocaleDateString("en-CA")
const nextDay=value=>{const date=new Date(`${value}T12:00:00`);date.setDate(date.getDate()+1);return dateKey(date)}
const normalize=value=>String(value||"").trim().toLowerCase()
const cancelled=row=>["cancelada","cancelled","anulada","anulado"].includes(normalize(row?.estado))
const roomIds=row=>[...new Set([row?.habitacion_id,...(row?.habitaciones_ids||[])].filter(Boolean).map(Number))]

const ARRIVAL_COLUMNS=[
  {key:"guest",label:"Huésped",required:true},{key:"room",label:"Habitación",required:true},{key:"pax",label:"Pax",required:true},{key:"note",label:"Notas",required:true},
  {key:"reservation",label:"Reserva"},{key:"time",label:"Hora"},{key:"phone",label:"Teléfono",defaultVisible:false},{key:"status",label:"Estado",defaultVisible:false},{key:"regime",label:"Régimen",defaultVisible:false},{key:"arrival",label:"Llegada",defaultVisible:false},{key:"departure",label:"Salida",defaultVisible:false},
]
const DEPARTURE_COLUMNS=[
  {key:"guest",label:"Huésped",required:true},{key:"room",label:"Habitación",required:true},{key:"pax",label:"Pax",required:true},{key:"note",label:"Notas",required:true},
  {key:"reservation",label:"Reserva"},{key:"time",label:"Hora"},{key:"phone",label:"Teléfono",defaultVisible:false},{key:"status",label:"Estado",defaultVisible:false},{key:"regime",label:"Régimen",defaultVisible:false},{key:"arrival",label:"Llegada",defaultVisible:false},{key:"departure",label:"Salida",defaultVisible:false},
]
const BREAKFAST_COLUMNS=[
  {key:"room",label:"Habitación",required:true},{key:"guest",label:"Huésped",required:true},{key:"pax",label:"Desayunos",required:true},
  {key:"included",label:"Incluidos"},{key:"extra",label:"Extras"},{key:"review",label:"Por revisar",required:true},
  {key:"regime",label:"Régimen"},{key:"note",label:"Notas",required:true},{key:"situation",label:"Situación"},
  {key:"reservation",label:"Reserva",defaultVisible:false},{key:"departure",label:"Salida",defaultVisible:false},{key:"phone",label:"Teléfono",defaultVisible:false},{key:"status",label:"Estado",defaultVisible:false},
]
async function mealItems(propertyId,rows){
 const all=[]
 for(let i=0;i<rows.length;i+=75){
  const ids=rows.slice(i,i+75).map(r=>r.id)
  for(let start=0;;start+=500){
   const {data,error}=await supabase.from("hotel_folio_items")
    .select("reservation_id,description,quantity,service_date,status,source_key,scheduled:metadata->>scheduled_service_date,mode:metadata->source_payload->>modo_cobro,from_day:metadata->source_payload->>desde,to_day:metadata->source_payload->>hasta")
    .eq("property_id",propertyId).in("reservation_id",ids).eq("status","active").like("source_key","service:%")
    .or("description.ilike.*desayuno*,description.ilike.*breakfast*").order("id").range(start,start+499)
   if(error)throw Error("No pudimos comprobar los desayunos extra. Volvé a cargar el informe.")
   for(const x of data)all.push({...x,metadata:{scheduled_service_date:x.scheduled,source_payload:{modo_cobro:x.mode,desde:x.from_day,hasta:x.to_day}}})
   if(data.length<500)break
  }
 }
 return all
}
const HOUSEKEEPING_COLUMNS=[
  {key:"room",label:"Habitación",required:true},{key:"operation",label:"Operación",required:true},{key:"note",label:"Notas",required:true},
  {key:"type",label:"Tipo"},{key:"roomStatus",label:"Estado"},{key:"task",label:"Tarea"},{key:"taskStatus",label:"Estado tarea",defaultVisible:false},{key:"responsible",label:"Responsable",defaultVisible:false},
]
const RESERVATION_TOTALS=[{key:"pax",label:"Pasajeros",value:rows=>rows.reduce((sum,row)=>sum+(Number(row.pax)||0),0)},{key:"rooms",label:"Habitaciones",value:rows=>rows.reduce((sum,row)=>sum+(Number(row.roomCount)||0),0)},{key:"rows",label:"Reservas",value:rows=>rows.length}]
const HOUSEKEEPING_TOTALS=[{key:"rooms",label:"Habitaciones",value:rows=>rows.length},{key:"tasks",label:"Tareas",value:rows=>rows.filter(row=>row.task&&row.task!=="—").length}]

function people(rows){
 const n=rows.reduce((sum,row)=>sum+row.pax,0)
 return n===1?"1 persona":n+" personas"
}
export default function ReceptionReportsWorkspace({propertyId,property,canOpenReports,timeZone}){
  const latest=useRef(0)
  const[mealError,setMealError]=useState(""),[services,setServices]=useState([]),[source,setSource]=useState("")
  const zone=timeZone||"America/Argentina/Buenos_Aires"
  const[day,setDay]=useState(()=>localDay(new Date(),zone))
  useEffect(()=>setDay(localDay(new Date(),zone)),[propertyId,zone])
  const[activeReport,setActiveReport]=useState("")
  const[rooms,setRooms]=useState([]),[reservations,setReservations]=useState([]),[tasks,setTasks]=useState([]),[profiles,setProfiles]=useState(new Map())
  const[sheetPrefs,setSheetPrefs]=useState({}),[sheetRows,setSheetRows]=useState({})
  const[loading,setLoading]=useState(true),[error,setError]=useState("")

  const load=useCallback(async()=>{
    if(!propertyId)return
    const request=++latest.current
    setLoading(true);setError("")
    try{
      const tomorrow=nextDay(day)
      const[roomRes,reservationRes,taskRes,prefRes,rowStateRes]=await Promise.all([
        supabase.from("habitaciones").select("id,nombre,tipo,estado,sort_order").eq("property_id",propertyId).eq("activa",true).order("sort_order").order("nombre"),
        supabase.from("reservas").select("id,numero_reserva,nombre_huesped,telefono_huesped,habitacion_id,habitaciones_ids,fecha_entrada,fecha_salida,estado,no_show,cantidad_huespedes,regimen,habitaciones_detalle,room_checkout_dates,merged_into_id,package_snapshot,hora_llegada_estimada,hora_salida_estimada,notas").eq("property_id",propertyId).lte("fecha_entrada",day).gte("fecha_salida",day).order("fecha_entrada"),
        supabase.from("hotel_housekeeping_tasks").select("id,room_id,task_type,status,assigned_to,scheduled_for,notes,updated_at").eq("property_id",propertyId).gte("scheduled_for",`${day}T00:00:00`).lt("scheduled_for",`${tomorrow}T00:00:00`).order("updated_at",{ascending:false}),
        supabase.from("hotel_report_sheet_preferences").select("report_key,settings").eq("property_id",propertyId),
        supabase.from("hotel_report_sheet_rows").select("report_key,row_key,note,hidden").eq("property_id",propertyId).eq("report_date",day),
      ])
      for(const result of[roomRes,reservationRes,taskRes,prefRes,rowStateRes])if(result.error)throw result.error
      const taskRows=taskRes.data||[],profileIds=[...new Set(taskRows.map(row=>row.assigned_to).filter(Boolean))]
      const profileRes=profileIds.length?await supabase.from("profiles").select("id,full_name").in("id",profileIds):{data:[],error:null}
      if(profileRes.error)throw profileRes.error
      let extraRows=[],mealIssue=""
      try{extraRows=await mealItems(propertyId,reservationRes.data||[])}
      catch{mealIssue="Falta comprobar los desayunos extra. Actualizá antes de usar el informe."}
      if(request!==latest.current)return
      setSource(propertyId+":"+day);setServices(extraRows);setMealError(mealIssue)
      setRooms(roomRes.data||[]);setReservations(reservationRes.data||[]);setTasks(taskRows);setProfiles(new Map((profileRes.data||[]).map(row=>[row.id,row.full_name])))
      setSheetPrefs(Object.fromEntries((prefRes.data||[]).map(row=>[row.report_key,row.settings||{}])))
      setSheetRows(Object.fromEntries((rowStateRes.data||[]).map(row=>[`${row.report_key}:${row.row_key}`,row])))
    }catch(err){if(request===latest.current){setSource("");setError(err?.message||"No se pudieron cargar los informes de recepción.")}}
    finally{if(request===latest.current)setLoading(false)}
  },[propertyId,day])
  useEffect(()=>{load();return()=>{latest.current++}},[load])
  useEffect(()=>{setActiveReport("")},[propertyId])
  usePmsAutoRefresh(propertyId,load,["reservas","habitaciones","hotel_housekeeping_tasks","hotel_folio_items"])

  const savePreference=useCallback((reportKey,settings)=>{
    setSheetPrefs(current=>({...current,[reportKey]:settings}))
    supabase.from("hotel_report_sheet_preferences").upsert({property_id:propertyId,report_key:reportKey,settings,updated_at:new Date().toISOString()},{onConflict:"property_id,report_key"}).then(({error:saveError})=>saveError&&setError(saveError.message))
  },[propertyId])
  const saveRowState=useCallback((reportKey,rowKey,patch)=>{
    const key=`${reportKey}:${rowKey}`,current=sheetRows[key]||{},next={...current,...patch}
    setSheetRows(state=>({...state,[key]:next}))
    supabase.from("hotel_report_sheet_rows").upsert({property_id:propertyId,report_key:reportKey,report_date:day,row_key:rowKey,note:String(next.note||""),hidden:Boolean(next.hidden),updated_at:new Date().toISOString()},{onConflict:"property_id,report_key,report_date,row_key"}).then(({error:saveError})=>saveError&&setError(saveError.message))
  },[propertyId,day,sheetRows])

  const roomMap=useMemo(()=>new Map(rooms.map(room=>[Number(room.id),room])),[rooms])
  const activeReservations=useMemo(()=>reservations.filter(row=>!cancelled(row)&&!row.no_show&&!row.merged_into_id&&!["fusionada","no_show","canceled","borrador","presupuesto","cotizacion","tentativa_expirada"].includes(normalize(row.estado))),[reservations])
  const roomLabel=useCallback(row=>roomIds(row).map(id=>roomMap.get(id)?.nombre).filter(Boolean).join(", ")||"Sin asignar",[roomMap])
  const arrivals=useMemo(()=>activeReservations.filter(row=>row.fecha_entrada===day),[activeReservations,day])
  const departures=useMemo(()=>activeReservations.filter(row=>row.fecha_salida===day),[activeReservations,day])
  const reservationsByRoom=useMemo(()=>{const map=new Map();for(const reservation of activeReservations){for(const id of roomIds(reservation)){if(!map.has(id))map.set(id,[]);map.get(id).push(reservation)}}return map},[activeReservations])
  const taskByRoom=useMemo(()=>{const map=new Map();for(const task of tasks){const id=Number(task.room_id);if(id&&!map.has(id))map.set(id,task)}return map},[tasks])
  const housekeeping=useMemo(()=>rooms.map(room=>{const stays=reservationsByRoom.get(Number(room.id))||[],task=taskByRoom.get(Number(room.id)),arrival=stays.some(row=>row.fecha_entrada===day),departure=stays.some(row=>row.fecha_salida===day),inHouse=stays.some(row=>row.fecha_entrada<day&&row.fecha_salida>day),operation=arrival&&departure?"Salida + llegada":departure?"Salida":arrival?"Llegada":inHouse?"Permanencia":"Libre";return{...room,operation,task,responsible:task?.assigned_to?profiles.get(task.assigned_to)||"Asignado":"—"}}),[rooms,reservationsByRoom,taskByRoom,profiles,day])

  const reservationRow=useCallback(row=>({id:`res-${row.id}`,reservation:row.numero_reserva||row.id,guest:row.nombre_huesped||"—",room:roomLabel(row),roomCount:Math.max(roomIds(row).length,1),pax:Number(row.cantidad_huespedes)||1,phone:row.telefono_huesped||"—",status:row.estado||"—",regime:row.regimen||"—",arrival:row.fecha_entrada,departure:row.fecha_salida,note:row.notas||""}),[roomLabel])
  const arrivalRows=useMemo(()=>arrivals.map(row=>({...reservationRow(row),time:row.hora_llegada_estimada||"—"})),[arrivals,reservationRow])
  const departureRows=useMemo(()=>departures.map(row=>({...reservationRow(row),time:row.hora_salida_estimada||"—"})),[departures,reservationRow])
  const breakfastRows=useMemo(()=>{
    const extras=breakfastExtras(services,day)
    return activeReservations.flatMap(row=>{
      const result=breakfastPlan(row,day,extras.get(String(row.id))||0)
      if(!result)return []
      const base=reservationRow(row)
      return [{...base,...result,room:result.ids.length?roomLabel({habitaciones_ids:result.ids}):base.room}]
    })
  },[services,activeReservations,day,reservationRow,roomLabel])
  const housekeepingRows=useMemo(()=>housekeeping.map(row=>({id:`room-${row.id}`,room:row.nombre,type:row.tipo||"—",roomStatus:row.estado||"—",operation:row.operation,task:row.task?.task_type?.replaceAll("_"," ")||"—",taskStatus:row.task?.status||"—",responsible:row.responsible,note:row.task?.notes||""})),[housekeeping])
  const breakfastPax=breakfastRows.reduce((sum,row)=>sum+Number(row.pax||0),0),breakfastReview=breakfastCount(breakfastRows,"review")
  const definitions=[
    {key:"arrivals",title:"Llegadas / check-in",subtitle:"Quién llega, a qué habitación y a qué hora.",columns:ARRIVAL_COLUMNS,rows:arrivalRows,totals:RESERVATION_TOTALS,defaultTotals:["pax","rooms"],summary:`${arrivalRows.length} ${arrivalRows.length===1?"reserva":"reservas"} · ${people(arrivalRows)}`,fileName:`informe-llegadas-${day}`},
    {key:"departures",title:"Salidas / check-out",subtitle:"Salidas previstas y horario estimado.",columns:DEPARTURE_COLUMNS,rows:departureRows,totals:RESERVATION_TOTALS,defaultTotals:["pax","rooms"],summary:`${departureRows.length} ${departureRows.length===1?"reserva":"reservas"} · ${people(departureRows)}`,fileName:`informe-salidas-${day}`},
    {key:"breakfasts",title:"Desayunos",subtitle:"Porciones incluidas en la noche anterior y extras para la fecha elegida.",columns:BREAKFAST_COLUMNS,rows:breakfastRows,totals:breakfastTotals,defaultTotals:["pax","extra","review"],summary:mealError?"Sin verificar":`${breakfastPax} ${breakfastPax===1?"desayuno":"desayunos"} · ${breakfastReview} por revisar`,fileName:`informe-desayunos-${day}`},
    {key:"housekeeping",title:"Housekeeping",subtitle:"Estado de habitaciones, rotación y tareas del día.",columns:HOUSEKEEPING_COLUMNS,rows:housekeepingRows,totals:HOUSEKEEPING_TOTALS,defaultTotals:["rooms","tasks"],summary:`${housekeepingRows.length} ${housekeepingRows.length===1?"habitación":"habitaciones"} · ${tasks.length} ${tasks.length===1?"tarea":"tareas"}`,fileName:`informe-housekeeping-${day}`},
  ]
  const selected=definitions.find(item=>item.key===activeReport)

  return <section className={`${s.page} ${selected?s.detailPage:""}`}>
    <header data-compact-controls data-hl-bar className={`${s.header} ${selected?s.detailHeader:""}`}>{selected?<button type="button" data-pms-back onClick={()=>setActiveReport("")}>← Volver a informes</button>:<strong>Operación del día</strong>}<div className={s.actions}><input aria-label="Fecha del informe" type="date" value={day} onChange={event=>setDay(event.target.value)}/><button type="button" onClick={load}>Actualizar</button>{!selected&&<ShiftTools key={propertyId+zone+property?.role} pid={propertyId} hotel={property?.name} role={property?.role} zone={zone} canOpenReports={canOpenReports}/>}</div></header>
    {error?<div className={s.notice}>{error}</div>:null}{loading?<div className={s.notice}>Actualizando informes…</div>:null}
    {mealError&&(!selected||selected.key==="breakfasts")&&<p role="alert" className={s.notice}>{mealError}</p>}
    {source!==propertyId+":"+day||(mealError&&selected?.key==="breakfasts")?null:!selected?<div className={s.reportList}>{definitions.map(item=><button type="button" className={s.reportCard} key={item.key} onClick={()=>setActiveReport(item.key)}>
      <div><h2>{item.title}</h2><p>{item.subtitle}</p><b>{item.summary}</b></div><span aria-hidden="true">→</span>
    </button>)}</div>:<div className={s.detailWorkspace}><Sheet pid={propertyId} reportKey={selected.key} title={selected.title} subtitle={selected.subtitle} day={day} propertyName={property?.name||"Propiedad activa"} fileName={selected.fileName} columns={selected.columns} rows={selected.rows} totalOptions={selected.totals} defaultTotals={selected.defaultTotals} preference={sheetPrefs[selected.key]} rowState={sheetRows} onPreferenceChange={savePreference} onRowStateChange={saveRowState}/></div>}
  </section>
}


function Sheet({pid,reportKey,title,subtitle,day,propertyName,fileName,columns,rows,totalOptions,defaultTotals,preference,rowState,onPreferenceChange,onRowStateChange}){
  const[columnsOpen,setColumnsOpen]=useState(false),[filterOpen,setFilterOpen]=useState(false),[totalsOpen,setTotalsOpen]=useState(false),[query,setQuery]=useState(""),[noteDrafts,setNoteDrafts]=useState({})
  const toolbarRef=useRef(null),columnsButtonRef=useRef(null),totalsButtonRef=useRef(null)
  useEffect(()=>{if(!columnsOpen&&!totalsOpen)return;const close=()=>{setColumnsOpen(false);setTotalsOpen(false)},outside=e=>{if(!toolbarRef.current?.contains(e.target))close()},escape=e=>{if(e.key==="Escape"){e.stopPropagation();close();(columnsOpen?columnsButtonRef:totalsButtonRef).current?.focus({preventScroll:true})}};document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape)}},[columnsOpen,totalsOpen]);
  const hasSavedPreference=Array.isArray(preference?.order)||Array.isArray(preference?.hidden),allKeys=columns.map(column=>column.key),savedOrder=Array.isArray(preference?.order)?preference.order.filter(key=>allKeys.includes(key)):[],order=[...savedOrder,...allKeys.filter(key=>!savedOrder.includes(key))]
  const defaultHidden=columns.filter(column=>!column.required&&column.defaultVisible===false).map(column=>column.key),hidden=new Set(hasSavedPreference?(preference?.hidden||[]):defaultHidden),ordered=order.map(key=>columns.find(column=>column.key===key)).filter(Boolean),visibleColumns=ordered.filter(column=>column.required||!hidden.has(column.key))
  const totalsEnabled=preference?.totals?.enabled!==false,totalKeys=Array.isArray(preference?.totals?.keys)?preference.totals.keys.filter(k=>totalOptions.some(o=>o.key===k)):defaultTotals
  useEffect(()=>{const next={};for(const row of rows){const saved=rowState[`${reportKey}:${row.id}`];next[row.id]=saved?.note??row.note??""}setNoteDrafts(next)},[rows,rowState,reportKey])
  const hiddenRows=rows.filter(row=>Boolean(rowState[`${reportKey}:${row.id}`]?.hidden)),shownRows=rows.filter(row=>!rowState[`${reportKey}:${row.id}`]?.hidden),normalizedQuery=normalize(query),filteredRows=normalizedQuery?shownRows.filter(row=>visibleColumns.some(column=>normalize(column.key==="note"?(noteDrafts[row.id]??row.note):row[column.key]).includes(normalizedQuery))):shownRows
  const displayRows=filteredRows.map(row=>({...row,note:noteDrafts[row.id]??row.note??""})),viewport=useReportViewport(visibleColumns.length),gridTemplate=`repeat(${visibleColumns.length},minmax(${viewport.cellWidth}px,1fr)) 38px`,minWidth=viewport.minWidth,totalParts=totalsEnabled?totalOptions.filter(option=>totalKeys.includes(option.key)).map(option=>`${option.label}: ${option.value(displayRows)}`):[],totalText=totalParts.join(" · ")
  const saveSettings=patch=>onPreferenceChange(reportKey,{...(preference||{}),...patch}),persistLayout=(nextOrder,nextHidden)=>saveSettings({order:nextOrder,hidden:nextHidden})
  const dragProps=useReportColumnDrag(order,nextOrder=>persistLayout(nextOrder,[...hidden]))
  function toggleColumn(key){const column=columns.find(item=>item.key===key);if(column?.required)return;const next=new Set(hidden);next.has(key)?next.delete(key):next.add(key);persistLayout(order,[...next])}
  function toggleTotal(key){const next=new Set(totalKeys);next.has(key)?next.delete(key):next.add(key);saveSettings({totals:{enabled:totalsEnabled,keys:[...next]}})}
  function setTotalsEnabled(enabled){saveSettings({totals:{enabled,keys:totalKeys}})}
  function saveNote(row){const note=noteDrafts[row.id]??"";onRowStateChange(reportKey,row.id,{note,hidden:Boolean(rowState[`${reportKey}:${row.id}`]?.hidden)})}
  function exportExcel(){downloadXlsx({fileName,title,subtitle,day,propertyName,columns:visibleColumns,rows:displayRows,totalText})}
  function printCurrent(){printSheet({title,subtitle,day,propertyName,columns:visibleColumns,rows:displayRows,totalText})}
  return <article className={s.report}>
    <header><div><small>INFORME EDITABLE</small><h2>{title}</h2><p>{subtitle}</p></div><span className={s.count}>{filteredRows.length} {filteredRows.length===1?"fila":"filas"}</span></header>
    {reportKey==="breakfasts"&&<MealSummary rows={displayRows}/>}
    <div className={s.sheetToolbar} ref={toolbarRef}>
      <button type="button" onClick={()=>{setColumnsOpen(false);setTotalsOpen(false);setFilterOpen(value=>!value)}} aria-expanded={filterOpen} className={filterOpen?s.activeTool:undefined}>⌕ Filtrar</button>
      <div className={s.columnWrap}><button ref={columnsButtonRef} type="button" onClick={()=>{setTotalsOpen(false);setColumnsOpen(value=>!value)}} aria-expanded={columnsOpen} className={columnsOpen?s.activeTool:undefined}>▦ Columnas</button>{columnsOpen?<div className={s.columnPanel} role="region" aria-label="Columnas del informe"><div className={s.popoverHead}><strong>Columnas del informe</strong><button type="button" aria-label="Cerrar columnas" onClick={()=>{setColumnsOpen(false);columnsButtonRef.current?.focus()}}>×</button><small className={s.dragHint}>Arrastrá los encabezados para cambiar el orden.</small></div><div className={s.optionScroll}>{ordered.map(column=><div className={s.columnOption} key={column.key}><label><input type="checkbox" checked={column.required||!hidden.has(column.key)} disabled={column.required} onChange={()=>toggleColumn(column.key)}/><span>{column.label}</span>{column.required?<small>Fija</small>:null}</label></div>)}</div><div className={s.popoverFoot}>{visibleColumns.length} de {ordered.length} visibles</div></div>:null}</div>
      <div className={s.totalWrap}><button ref={totalsButtonRef} type="button" onClick={()=>{setColumnsOpen(false);setTotalsOpen(value=>!value)}} aria-expanded={totalsOpen} className={totalsOpen?s.activeTool:undefined}>Σ Totales</button>{totalsOpen?<div className={s.totalPanel} role="region" aria-label="Totales del informe"><div className={s.popoverHead}><strong>Totales</strong><button type="button" aria-label="Cerrar totales" onClick={()=>{setTotalsOpen(false);totalsButtonRef.current?.focus()}}>×</button></div><div className={s.optionScroll}><label className={s.totalMaster}><input type="checkbox" checked={totalsEnabled} onChange={event=>setTotalsEnabled(event.target.checked)}/><span>Mostrar totales abajo</span></label>{totalOptions.map(option=><label key={option.key}><input type="checkbox" checked={totalKeys.includes(option.key)} disabled={!totalsEnabled} onChange={()=>toggleTotal(option.key)}/><span>{option.label}</span></label>)}</div></div>:null}</div>
      <div className={s.zoomControls}><span>Vista</span><button type="button" onClick={viewport.zoomOut} aria-label="Achicar informe">−</button><b>{viewport.zoomPercent}%</b><button type="button" onClick={viewport.zoomIn} aria-label="Agrandar informe">+</button><button type="button" onClick={viewport.fitToWidth}>Ajustar</button></div>
      {hiddenRows.length?<button type="button" onClick={()=>hiddenRows.forEach(row=>onRowStateChange(reportKey,row.id,{hidden:false,note:noteDrafts[row.id]??row.note??""}))}>↶ Restaurar {hiddenRows.length}</button>:null}
      <span className={s.toolbarSpacer}/>{reportKey==="arrivals"&&<ArrivalCards key={pid+day} pid={pid} hotel={propertyName} day={day} rows={displayRows}/>}<button type="button" onClick={exportExcel}>↓ Excel</button><button type="button" className={s.printButton} onClick={printCurrent}>⎙ Imprimir / PDF</button>
    </div>
    {filterOpen?<div className={s.filterBar}><input autoFocus value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar en este informe…"/><span>{filteredRows.length} de {shownRows.length} filas</span>{query?<button type="button" onClick={()=>setQuery("")}>Limpiar</button>:null}</div>:null}
    <div className={s.tableShell} ref={viewport.shellRef} onScroll={viewport.onShellScroll}><div className={s.table} style={{"--sheet-grid":gridTemplate,"--sheet-min":`${minWidth}px`}}><div className={s.head}>{visibleColumns.map(column=><span key={column.key} className={s.draggableHead} title="Arrastrá para cambiar la posición" {...dragProps(column.key)}><i aria-hidden="true">⋮⋮</i>{column.label}</span>)}<span className={s.rowActionHead}/></div>{filteredRows.length?filteredRows.map(row=><div className={s.row} key={row.id}>{visibleColumns.map(column=>column.key==="note"?<input key={column.key} className={s.noteInput} value={noteDrafts[row.id]??""} onChange={event=>setNoteDrafts(current=>({...current,[row.id]:event.target.value}))} onBlur={()=>saveNote(row)} placeholder="Escribir nota…"/>:<span key={column.key} title={String(row[column.key]??"")}>{row[column.key]??"—"}</span>)}<button type="button" className={s.removeRow} title="Quitar de este informe" onClick={()=>onRowStateChange(reportKey,row.id,{hidden:true,note:noteDrafts[row.id]??row.note??""})}>×</button></div>):<div className={s.empty}>No hay datos para esta fecha con los filtros actuales.</div>}</div></div>
    <div className={s.bottomScroller} ref={viewport.bottomRef} onScroll={viewport.onBottomScroll} aria-label="Desplazamiento horizontal del informe"><div style={{width:`${minWidth}px`}}/></div>
    {totalsEnabled&&totalParts.length?<div className={s.totalBar}><strong>TOTAL</strong>{totalParts.map(part=><span key={part}>{part}</span>)}</div>:null}
    <footer><span>{filteredRows.length} fila{filteredRows.length===1?"":"s"} · {visibleColumns.length} columnas visibles</span><span>Las notas, columnas, filas ocultas y totales quedan guardados.</span></footer>
  </article>
}