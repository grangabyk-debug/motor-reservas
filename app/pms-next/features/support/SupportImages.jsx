"use client"
import{useEffect,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import s from"./supportImages.module.css"
const bucket="hotel-support-images",limit=5*1024*1024,types={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}
async function valid(file){
 if(!file||!types[file.type])throw Error("Elegí una imagen JPG, PNG o WebP.")
 if(file.size>limit||file.size===0)throw Error("La imagen debe pesar hasta 5 MB.")
 const a=new Uint8Array(await file.slice(0,12).arrayBuffer())
 const ok=file.type==="image/jpeg"?a[0]===255&&a[1]===216&&a[2]===255:file.type==="image/png"?[137,80,78,71,13,10,26,10].every((v,i)=>a[i]===v):String.fromCharCode(...a.slice(0,4))==="RIFF"&&String.fromCharCode(...a.slice(8,12))==="WEBP"
 if(!ok)throw Error("El archivo no parece una imagen válida.")
}
export function useSupportAttachment(){
 const[file,setFile]=useState(null),[error,setError]=useState(""),[checking,setChecking]=useState(false)
 const serial=useRef(0)
 function clear(){serial.current++;setFile(null);setError("");setChecking(false)}
 async function choose(next){if(!next)return;const n=++serial.current;setChecking(true);setError("");try{await valid(next);if(n===serial.current)setFile(next)}catch(e){if(n===serial.current)setError(e.message)}finally{if(n===serial.current)setChecking(false)}}
 function paste(e){const item=Array.from(e.clipboardData?.items||[]).find(x=>x.kind==="file"&&x.type.startsWith("image/"));if(item){e.preventDefault();choose(item.getAsFile())}}
 return{file,error,checking,choose,clear,paste}
}
export async function uploadSupportImage(file,propertyId,threadId,userId){
 if(!file)return null
 await valid(file)
 const path=[propertyId,threadId,userId,crypto.randomUUID()+"."+types[file.type]].join("/")
 const{error}=await supabase.storage.from(bucket).upload(path,file,{contentType:file.type,cacheControl:"60",upsert:false})
 if(error)throw Error("No se pudo subir la imagen. Intentá nuevamente.")
 return path
}
export async function discardSupportImage(path){if(path){try{await supabase.storage.from(bucket).remove([path])}catch{}}}
function useObjectUrl(file){const[url,setUrl]=useState("");useEffect(()=>{if(!file){setUrl("");return}const u=URL.createObjectURL(file);setUrl(u);return()=>URL.revokeObjectURL(u)},[file]);return url}
export function ImagePicker({attachment,disabled=false}){
 const input=useRef(null)
 return <><input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden style={{display:"none"}} onChange={e=>{attachment.choose(e.target.files?.[0]);e.target.value=""}}/><button type="button" className={s.pick} disabled={disabled||attachment.checking} title="Adjuntar imagen (hasta 5 MB)" aria-label="Adjuntar imagen" onClick={()=>input.current?.click()}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m21 11.5-8.5 8.5a5 5 0 0 1-7.1-7.1l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-2.8-2.8l8.5-8.5"/></svg></button></>
}
export function ImageDraft({attachment,disabled=false}){
 const url=useObjectUrl(attachment.file)
 return attachment.file||attachment.error||attachment.checking?<div className={s.draft}>{attachment.file&&<><img src={url||undefined} alt="Vista previa de imagen"/><span><b>Imagen adjunta</b><small>{(attachment.file.size/1024/1024).toFixed(2)} MB · Revisá que no incluya datos sensibles.</small></span><button type="button" disabled={disabled} onClick={attachment.clear} aria-label="Quitar imagen">×</button></>}{attachment.checking&&<small>Comprobando imagen…</small>}{attachment.error&&<small role="alert" className={s.error}>{attachment.error}</small>}</div>:null
}
export function SupportImage({path,storageBucket=bucket}){
 const[blob,setBlob]=useState(null),[error,setError]=useState(false),[attempt,setAttempt]=useState(0)
 const url=useObjectUrl(blob),dialog=useRef(null)
 useEffect(()=>{let alive=true;setBlob(null);setError(false);if(!path)return;supabase.storage.from(storageBucket).download(path).then(({data,error})=>{if(!alive)return;if(error||!data||!types[data.type])setError(true);else setBlob(data)}).catch(()=>{if(alive)setError(true)});return()=>{alive=false}},[path,attempt,storageBucket])
 if(!path)return null
 const name="captura-soporte."+ (types[blob?.type]||"png")
 return <div className={s.image}>{error?<button type="button" className={s.retry} onClick={()=>setAttempt(a=>a+1)}>No se pudo cargar · Reintentar</button>:!url?<span className={s.loading}>Cargando imagen…</span>:<><button type="button" className={s.preview} aria-label="Ampliar imagen adjunta" onClick={()=>dialog.current?.showModal()}><img src={url} alt="Imagen adjunta a la conversación" loading="lazy"/><span>Ampliar imagen ↗</span></button><dialog ref={dialog} className={s.dialog} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close()}}><header><b>Imagen de soporte</b><a href={url} download={name}>Descargar</a><button type="button" aria-label="Cerrar imagen" onClick={()=>dialog.current?.close()}>×</button></header><img src={url} alt="Imagen de soporte ampliada"/></dialog></>}</div>
}
