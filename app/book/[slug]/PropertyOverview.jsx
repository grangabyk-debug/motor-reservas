"use client"
import {useRef,useState} from "react"
import s from "./propertyOverview.module.css"

export default function PropertyOverview({engine,gallery}){
 const modal=useRef(null)
 const [index,setIndex]=useState(0)
 const shift=n=>setIndex(i=>(i+n+gallery.length)%gallery.length)
 const policy=engine.default_cancellation_policy?.description||engine.cancellation_policy
 if(!gallery.length&&!engine.description&&!engine.booking_message&&!policy)return null
 return <section className={s.overview} aria-label="Información del alojamiento">
  <h2>Información del alojamiento</h2>
  <div className={s.content}>
   {gallery.length>0&&<div className={s.photos}>
    {gallery.slice(0,2).map((photo,i)=><button key={photo} type="button" aria-label={"Ver foto "+(i+1)} onClick={()=>{setIndex(i);modal.current.showModal()}}>
     <img alt="" src={photo} loading="lazy"/>{i===1&&gallery.length>2&&<span>+{gallery.length-2} fotos</span>}
    </button>)}
   </div>}
   <div className={s.text}>
    {engine.description&&<p>{engine.description}</p>}
    {engine.booking_message&&<p>{engine.booking_message}</p>}
    {policy&&<details><summary>Política de cancelación</summary><p>{policy}</p></details>}
   </div>
  </div>
  {gallery.length>0&&<dialog ref={modal} aria-label="Fotos del alojamiento" onKeyDown={e=>{if(e.key==="ArrowRight")shift(1);if(e.key==="ArrowLeft")shift(-1)}}>
   <div><span>{index+1} de {gallery.length}</span><button type="button" onClick={()=>modal.current.close()}>Cerrar</button></div>
   <img src={gallery[index]} alt={engine.name+" · foto "+(index+1)}/>
   {gallery.length>1&&<div><button type="button" onClick={()=>shift(-1)}>Anterior</button><button type="button" onClick={()=>shift(1)}>Siguiente</button></div>}
  </dialog>}
 </section>
}
