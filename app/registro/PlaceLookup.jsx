"use client"
import{useEffect,useRef,useState}from"react"
import ui from"./registro.module.css"
const key=process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
let loader;
function loadPlaces(){
 if(window.google?.maps?.importLibrary)return window.google.maps.importLibrary("places")
 if(!loader)loader=new Promise((resolve,reject)=>{
  const script=document.createElement("script");const cb="hlDemoPlacesReady";let timer;
  const fail=()=>{clearTimeout(timer);delete window[cb];script.remove();loader=null;reject(Error("places_unavailable"))};
  window[cb]=()=>{clearTimeout(timer);delete window[cb];window.google.maps.importLibrary("places").then(resolve,reject)};
  script.src="https://maps.googleapis.com/maps/api/js?"+new URLSearchParams({key,loading:"async",v:"weekly",language:"es",callback:cb});script.async=true;script.onerror=fail;timer=setTimeout(fail,12000);document.head.appendChild(script)
 });
 return loader
}
export default function PlaceLookup({placeId,onSelect}){
 const[enabled,setEnabled]=useState(false),[status,setStatus]=useState("idle"),mount=useRef(null);
 useEffect(()=>{if(!enabled||!key)return;let cancelled=false,widget,listener;setStatus("loading");loadPlaces().then(({PlaceAutocompleteElement})=>{
 if(cancelled||!mount.current)return;
 widget=new PlaceAutocompleteElement({includedPrimaryTypes:["establishment"]});widget.setAttribute("aria-label","Buscar alojamiento en Google Maps");widget.placeholder="Buscá tu alojamiento";
 listener=e=>{const id=e.placePrediction?.placeId||e.placePrediction?.toPlace()?.id;if(typeof id==="string"&&/^[A-Za-z0-9_-]{1,255}$/.test(id)){onSelect(id);setStatus("selected")}};
 widget.addEventListener("gmp-select",listener);widget.addEventListener("gmp-error",()=>setStatus("error"));mount.current.appendChild(widget);setStatus("ready")
 }).catch(()=>{if(!cancelled)setStatus("error")});return()=>{cancelled=true;if(widget){widget.removeEventListener("gmp-select",listener);widget.remove()}}},[enabled,onSelect])
 if(!key)return <small className={ui.lookupHint}>Si tu alojamiento no está registrado en internet, igualmente podés completar los datos manualmente.</small>
 return <div className={ui.lookup}><div><b>¿Tu alojamiento aparece en Google Maps?</b><p>Opcional: vinculá su ficha pública. Los datos del formulario los completás vos.</p></div>{placeId?<div className={ui.lookupSelected}>✓ Ficha seleccionada <button type="button" onClick={()=>{onSelect("");setEnabled(false)}}>Quitar</button></div>:!enabled?<button type="button" className={ui.lookupButton} onClick={()=>setEnabled(true)}>Buscar en Google Maps</button>:null}<div ref={mount} hidden={Boolean(placeId)||!enabled}/>{status==="loading"&&!placeId&&<small role="status">Cargando buscador…</small>}{status==="error"&&!placeId&&<small role="status">El buscador no está disponible. Podés continuar manualmente.</small>}{enabled&&<small>La búsqueda usa Google Maps y sus <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">políticas de privacidad</a>.</small>}</div>
}
