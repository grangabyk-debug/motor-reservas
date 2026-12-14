"use client"
import{useEffect,useRef,useState}from"react"
import{lodgingSearchUrl,lodgingResults}from"./lodgingLookup.mjs"
import ui from"./registro.module.css"
export default function PlaceLookup({name,city,country,onSelect}){
 const[status,setStatus]=useState("idle"),[results,setResults]=useState([]),[selected,setSelected]=useState(""),request=useRef(null),last=useRef(0),selection=useRef(null);
 const url=lodgingSearchUrl(name,city,country);
 useEffect(()=>()=>{request.current?.abort()},[]);
 useEffect(()=>{const chosen=selection.current;if(chosen&&name===chosen.name&&country===chosen.country&&(!chosen.city||city===chosen.city))return;selection.current=null;const old=request.current;request.current=null;old?.abort();setResults([]);setStatus("idle");setSelected("")},[name,city,country]);
 async function search(){if(!url||request.current||Date.now()-last.current<1000)return;last.current=Date.now();const controller=new AbortController();request.current=controller;setStatus("loading");setResults([]);setSelected("");const timeout=setTimeout(()=>controller.abort(),8000);try{const response=await fetch(url,{signal:controller.signal,credentials:"omit",referrerPolicy:"no-referrer"});if(!response.ok)throw Error("unavailable");const rows=lodgingResults(await response.json(),country);if(controller.signal.aborted||request.current!==controller)return;setResults(rows);setStatus(rows.length?"ready":"empty")}catch{if(request.current===controller)setStatus("error")}finally{clearTimeout(timeout);if(request.current===controller)request.current=null}}
 return <div className={ui.lookup}><div><b>Encontrá tu alojamiento en internet</b><p>Buscá por nombre y país. Si hay varios resultados, agregá la localidad.</p></div><button type="button" className={ui.lookupButton} disabled={!url||status==="loading"} onClick={search}>{status==="loading"?"Buscando…":"Buscar alojamiento"}</button>
 {status==="ready"&&<div className={ui.lookupResults} role="group" aria-label="Alojamientos encontrados">{results.map(r=><button type="button" key={r.id} onClick={()=>{selection.current=r;onSelect(r);setResults([]);setSelected(r.name);setStatus("selected")}}><b>{r.name}</b><small>{r.label||"Localidad no disponible; completala manualmente"}</small></button>)}</div>}
 <small role="status">{status==="empty"?"No encontramos coincidencias. Probá otro nombre o continuá manualmente.":status==="error"?"El buscador no está disponible. Podés continuar manualmente.":status==="selected"?selected+" seleccionado. Revisá los datos.":!url?"Escribí al menos 3 caracteres del nombre.":"La búsqueda es opcional; podés ingresar todos los datos manualmente."}</small>
 <small>Datos © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> · búsqueda mediante <a href="https://photon.komoot.io/" target="_blank" rel="noreferrer">Photon</a>. Se envían sólo nombre, localidad y país al buscar.</small></div>
}
