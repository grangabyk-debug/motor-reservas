"use client"
import {useEffect,useMemo,useRef,useState} from "react"
import {loadImportContext,loadImportBatch,stageImportBatch,commitImportBatch} from "./importCenterData"
import {buildNormalizedRows,IMPORT_FIELDS,parseDelimited,REQUIRED_IMPORT_FIELDS,suggestMapping,uniqueSourceRooms,fold} from "./importCenterParser.mjs"
import s from "./importCenter.module.css"
import controls from "../../components/system/pmsAction.module.css"
const STATUS={valid:"Lista",invalid:"Corregir",duplicate:"Duplicada",skipped:"Omitida",imported:"Importada",failed:"Error",staged:"Pendiente"}
const BATCH={draft:"Preparando",validated:"Con observaciones",ready:"Listo para importar",importing:"Importando",completed:"Importado",failed:"Falló",cancelled:"Cancelado"}
const template="referencia externa;huésped;entrada;salida;habitación;total;moneda;estado;email;teléfono;pax;pagado;canal;notas\r\n"
const currencyFormat=(n,c)=>{try{return n===""||!Number.isFinite(Number(n))?"—":new Intl.NumberFormat("es-AR",{style:"currency",currency:c||"ARS",currencyDisplay:"code"}).format(Number(n))}catch{return "—"}}
function matchRooms(names,rooms){const out={};for(const name of names){const hits=rooms.filter(r=>fold(r.nombre)===fold(name));if(hits.length===1)out[name]=String(hits[0].id)}return out}
export default function ImportCenter({propertyId,sourceSystem="",currency="ARS",canManage=true,onImported}){
 const [context,setContext]=useState(null),[parsed,setParsed]=useState(null),[fileName,setFileName]=useState(""),[source,setSource]=useState(sourceSystem||"PMS anterior"),[mapping,setMapping]=useState({}),[roomMap,setRoomMap]=useState({}),[batch,setBatch]=useState(null),[busy,setBusy]=useState(""),[notice,setNotice]=useState(""),[error,setError]=useState(""),[confirmed,setConfirmed]=useState(false)
 const locked=useRef(false)
 async function reload(){const result=await loadImportContext(propertyId);setContext(result);return result}
 useEffect(()=>{let live=true;loadImportContext(propertyId).then(v=>{if(live)setContext(v)}).catch(()=>{if(live)setError("No se pudo cargar las habitaciones. Volvé a abrir el importador.")});return()=>{live=false}},[propertyId])
 const sourceRooms=useMemo(()=>parsed?uniqueSourceRooms(parsed.rows,mapping):[],[parsed,mapping])
 const missing=REQUIRED_IMPORT_FIELDS.filter(id=>!mapping[id]),unmapped=sourceRooms.filter(name=>!roomMap[name]),stats=batch?.batch?.stats||{},rows=batch?.rows||[]
 function invalidate(){setBatch(null);setConfirmed(false);setNotice("");setError("")}
 async function choose(e){const f=e.target.files?.[0];e.target.value="";if(!f||locked.current)return;invalidate();setParsed(null);setFileName("");locked.current=true;setBusy("file")
  try{if(f.size>2500000)throw Error("El archivo supera 2,5 MB. Dividilo en partes.");const data=parseDelimited(await f.text()),suggested=suggestMapping(data.headers);setParsed(data);setFileName(f.name);setMapping(suggested);setRoomMap(matchRooms(uniqueSourceRooms(data.rows,suggested),context?.rooms||[]));setNotice(data.rows.length+" filas leídas. Revisá el archivo antes de importar.")}catch(err){setError(err.message||"No pudimos leer el archivo.")}finally{locked.current=false;setBusy("")}
 }
 function change(field,value){invalidate();const next={...mapping,[field]:value};if(!value)delete next[field];setMapping(next);if(field==="room"||field==="status")setRoomMap(matchRooms(uniqueSourceRooms(parsed.rows,next),context?.rooms||[]))}
 async function validate(){if(locked.current||!canManage||!parsed||missing.length)return;locked.current=true;setBusy("validate");invalidate()
  try{const data=await stageImportBatch({propertyId,sourceSystem:source,fileName,mapping:{columns:mapping,rooms:roomMap},rows:buildNormalizedRows({rows:parsed.rows,mapping,roomMap,defaultCurrency:currency})});setBatch(data);setNotice(data.batch.status==="ready"?"Validación completada. Revisá el resultado.":"Hay filas que necesitan corrección. Ajustá el archivo y volvé a validarlo.");await reload()}catch(err){setError(err.message||"No se pudo validar el archivo.")}finally{locked.current=false;setBusy("")}
 }
 async function openBatch(id){if(locked.current)return;locked.current=true;setBusy("history");invalidate();setParsed(null);try{setBatch(await loadImportBatch({propertyId,batchId:id}))}catch(err){setError(err.message||"No se pudo abrir el lote.")}finally{locked.current=false;setBusy("")}}
 async function commit(){if(locked.current||!canManage||!confirmed||batch?.batch?.status!=="ready"||!stats.valid)return;locked.current=true;setBusy("commit");setError("");setNotice("")
  try{const result=await commitImportBatch(batch.batch.id);setBatch(await loadImportBatch({propertyId,batchId:batch.batch.id}));setParsed(null);setNotice("Importación completada: "+result.imported+" reservas, "+result.duplicates+" duplicadas y "+result.skipped+" omitidas.");await reload();onImported?.();window.dispatchEvent(new CustomEvent("hl:onboarding-changed",{detail:{propertyId}}));window.dispatchEvent(new CustomEvent("hl:pms-data-updated",{detail:{propertyId}}))}catch(err){setError(err.message||"No se pudo confirmar la importación. Consultá el historial antes de reintentar.")}finally{locked.current=false;setBusy("");setConfirmed(false)}
 }
 if(!canManage)return null
 return <section className={s.root} aria-label="Importar reservas">
 <header><div><h3>Importar reservas</h3><p>1. Elegí el archivo · 2. Revisá los datos · 3. Importá las reservas.</p></div><a className={controls.secondary} download="plantilla-reservas.csv" href={"data:text/csv;charset=utf-8,%EF%BB%BF"+encodeURIComponent(template)}>Descargar plantilla CSV</a></header>
 <p className={s.help}>Reservas individuales futuras y datos de huéspedes, con total contratado en ARS o USD. Las canceladas y las históricas se omiten. Si el archivo tiene anticipos, asigná esa columna para detectar los saldos pendientes de conciliar. Los anticipos anteriores y las estadías en curso requieren conciliación manual. No se generan cobros ni se sincronizan canales.</p>
 {error&&<p role="alert" className={s.error}>{error}</p>}{notice&&<p role="status" className={s.notice}>{notice}</p>}
 {!context?<p role="status">Cargando habitaciones…</p>:<div className={s.upload}>
 <label>Origen del archivo<input value={source} maxLength={120} disabled={!!busy} onChange={e=>{setSource(e.target.value);invalidate()}}/></label>
 <label>Elegir archivo CSV o TSV<input type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" disabled={!!busy||!context.rooms.length} onChange={choose}/><small>Hasta 2500 filas · 2,5 MB. En Excel, guardá como CSV. Usá importes sin separadores de miles.</small></label>
 {!context.rooms.length&&<p role="alert">Cargá las habitaciones del hotel antes de importar.</p>}
 </div>}
 {parsed&&<><section className={s.review}><h4>{fileName} · {parsed.rows.length} filas</h4><p>{missing.length?missing.length+" campos obligatorios sin reconocer":"Columnas obligatorias reconocidas"} · {unmapped.length?unmapped.length+" habitaciones por asignar":"Habitaciones reconocidas"}</p>
 <details open={missing.length>0||undefined}><summary>Revisar columnas ({Object.keys(mapping).length} reconocidas)</summary><div className={s.grid}>{IMPORT_FIELDS.map(([id,label])=><label key={id}>{label}<select disabled={!!busy} value={mapping[id]||""} onChange={e=>change(id,e.target.value)}><option value="">No importar</option>{parsed.headers.map(h=><option key={h} value={h}>{h}</option>)}</select></label>)}</div></details>
 {sourceRooms.length>0&&<details open={unmapped.length>0||undefined}><summary>Revisar habitaciones ({sourceRooms.length-unmapped.length}/{sourceRooms.length})</summary><div className={s.grid}>{sourceRooms.map(name=><label key={name}>{name}<select disabled={!!busy} value={roomMap[name]||""} onChange={e=>{invalidate();setRoomMap(m=>({...m,[name]:e.target.value}))}}><option value="">Elegir habitación</option>{context.rooms.map(room=><option key={room.id} value={room.id}>{room.nombre} · {room.tipo||"Habitación"}</option>)}</select></label>)}</div></details>}
 <div className={s.actions}><button className={s.primary} type="button" onClick={validate} disabled={!!busy||missing.length>0}>{busy==="validate"?"Validando…":"Validar archivo"}</button></div></section></>}
 {batch&&<section className={s.review}><h4>{batch.batch.file_name} · {BATCH[batch.batch.status]||batch.batch.status}</h4><div className={s.stats}>{[["Total",stats.total],["Listas",stats.valid],["Corregir",stats.invalid],["Duplicadas",stats.duplicates],["Omitidas",stats.skipped],["Importadas",stats.imported]].map(([label,n])=><span key={label}><b>{n??0}</b>{label}</span>)}</div>
 <div className={s.table}><table><thead><tr><th>Fila</th><th>Huésped</th><th>Estadía</th><th>Habitación</th><th>Total</th><th>Resultado</th></tr></thead><tbody>{rows.map(row=>{const n=row.normalized_data||{},v=row.validation||{},room=context?.rooms.find(x=>String(x.id)===String(n.room_id));return <tr key={row.id}><td>{row.row_number}</td><td>{n.guest_name||"—"}</td><td>{n.check_in||"—"} → {n.check_out||"—"}</td><td>{room?.nombre||n.room_source||"—"}</td><td>{currencyFormat(n.total,n.currency||currency)}</td><td><b data-status={row.import_status}>{STATUS[row.import_status]||row.import_status}</b>{[...(v.errors||[]),...(v.warnings||[])].map((msg,i)=><small key={i}>{msg}</small>)}</td></tr>})}</tbody></table></div>
 {(stats.total||0)>rows.length&&<p className={s.help}>Se muestran hasta 100 filas{stats.invalid>0?" con errores":""}. La validación incluye todo el archivo ({stats.total} filas).</p>}
 {batch.batch.status==="ready"&&stats.valid>0&&<div className={s.confirm}><label><input type="checkbox" checked={confirmed} disabled={!!busy} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo que revisé las reservas y sus importes.</label><button className={s.primary} type="button" disabled={!confirmed||!!busy} onClick={commit}>{busy==="commit"?"Importando…":"Importar "+stats.valid+" reservas"}</button></div>}
 {batch.batch.status==="ready"&&!stats.valid&&<p>No hay reservas nuevas para importar.</p>}
 {stats.invalid>0&&<p role="alert">Corregí las filas indicadas y volvé a cargar el archivo. No se importará un lote con errores.</p>}
 </section>}
 {context?.batches.length>0&&<details className={s.history}><summary>Historial de importaciones ({context.batches.length})</summary>{context.batches.map(item=><button key={item.id} type="button" className={controls.secondary} disabled={!!busy} onClick={()=>openBatch(item.id)}>{item.file_name} · {BATCH[item.status]||item.status} · {item.stats?.imported??item.stats?.valid??0}/{item.stats?.total??0}</button>)}</details>}
 </section>
}
