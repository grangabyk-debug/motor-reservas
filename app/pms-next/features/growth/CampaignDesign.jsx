"use client"
import {useRef,useState} from "react"
import {confirmPms} from "../../core/pmsConfirm"
import {design,gallery,personalize,reorder,tones} from "./campaignModel.mjs"
import s from "./campaigns.module.css"

const labels={title:"Título",text:"Texto",image:"Imagen",button:"Botón",line:"Separador",html:"Código HTML"}
const tools=[["blocks","Bloques","Ordená los elementos arrastrándolos o con las flechas."],["rich","Texto enriquecido","Escribí un mensaje con formato."],["html","Pegar código","Previsualizá un correo escrito en HTML."]]

function Postcard({theme}){
  const forest=theme==="forest",sail=theme==="aqua",city=theme==="blue"||theme==="wine"
  const night=theme==="night",party=theme==="amber"
  return <svg aria-hidden="true" className={s.postcard} viewBox="0 0 180 54" fill="currentColor">
    <path d="M0 0H180V54H0Z" opacity={night?1:.12}/>
    {night?<g fill="#ffe7a5">
      <path d="M130 6a12 12 0 1 0 13 14q-15 2-13-14Z"/>
      {[17,42,55,71,87,100,117,156,170].map(x=><circle key={x} cx={x} cy={x*x%25+4} r=".9"/>)}
    </g>:!party&&<circle cx={forest||city?46:128} cy={theme==="clay"?28:17} r={theme==="clay"?20:11} fill="#f6b954"/>}
    {party?<g>
      {[14,36,57,119,141,164].map((x,i)=><g key={x} transform={"translate("+x+" "+(i%2?17:28)+")"}>
        <path d="M0 4q-3 9 0 13t0 11" fill="none" stroke="currentColor" strokeWidth=".7"/>
        <ellipse rx="8" ry="10" fill={i%3===0?"#f9b944":i%3===1?"#ca6653":"#469b9a"}/>
      </g>)}
      <path d="M70 45h40V31H70zm6-15h28V19H76Z"/>
      <path d="M68 47h44M80 19v-7m10 7v-7m10 7v-7" stroke="#d48e21" strokeWidth="2"/>
      {[80,90,100].map(x=><path key={x} d={"M"+x+" 4q-5 7 0 7t0-7"} fill="#e9702d"/>)}
    </g>:<>
      <path opacity={night ? .32 : .4} fill={night?"#dad7ff":"currentColor"} d={sail?"M0 39 34 14 77 38H114L180 21V54H0Z":"M0 37 29 15 48 26 77 6 127 38 158 19 180 34V54H0Z"}/>
      <path opacity=".7" d="M0 27 46 41 90 26 143 41 180 30V54H0Z"/>
      {city?<g>{[8,26,44,62,80,98,116,134,152,170].map((x,i)=>{
        const h=theme==="wine"?x%21+6:(9-i)*3+8
        return <g key={x}><rect x={x-8} y={48-h} width="17" height={h}/><path d={"M"+(x-5)+" "+(52-h)+"h10"} stroke="#ffe9b7" strokeDasharray="2 2" strokeWidth="2"/></g>
      })}<path d="M0 47H180V54H0Z"/></g>:<path fill={night?"#1c1a37":"currentColor"} d="M0 43Q31 34 78 44T180 40V54H0Z"/>}
      {forest&&[10,20,28,65,72,119,129,140,160,170].map(x=><path key={x} transform={"translate("+x+" 47) scale("+(x%7+5)/9+")"} d="M0-26 9-7 6-7 11 1H-11L-6-7H-9Z"/>)}
      {sail&&<g fill="#fff"><path d="M85 40h33l-6 5H91ZM99 10v28H86Zm3 5 12 23h-12Z"/><path d="M79 48h14m6 2h21M39 46h23" stroke="#fff"/></g>}
    </>}
  </svg>
}
export function Thumb({item}){
  return <div className={s.thumb} aria-hidden="true" style={{"--ink":tones[item.theme]||tones.navy}}>
    <div><b/>{item.method==="blocks"&&<Postcard theme={item.theme}/>}<i/><i/><i/><b/><i/><i/></div>
  </div>
}
export function Gallery({items,choose,manage}){
  return <div className={s.tiles}>{items.map((row,i)=>{
    const item=row.content||row
    return <div key={row.id||i} className={s.tile}><button onClick={()=>choose(item)}><Thumb item={item}/><b>{item.name}</b></button>
      {row.id&&manage&&<button onClick={()=>manage(row)}>{row.archived?"Restaurar":"Archivar"}</button>}
    </div>
  })}</div>
}
const escapeText=text=>text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
function frame(markup){
  // Un documento aislado sin navegación, scripts, cookies ni carga de recursos remotos.
  const template=document.createElement("template")
  template.innerHTML=markup
  const allowed="p br span h1 h2 h3 h4 b strong em i u ol ul li div table tbody thead tr td th blockquote hr center small".split(" ")
  for(const node of template.content.querySelectorAll("*")){
    if(!allowed.includes(node.localName)||node.namespaceURI!=="http://www.w3.org/1999/xhtml"){
      if(node.localName==="a")node.replaceWith(document.createTextNode(node.textContent))
      else node.remove()
      continue
    }
    const safe=document.createElement("span").style
    for(const key of ["font-size","font-weight","text-align","line-height","color","background-color","padding","margin","border-radius","width","max-width"]){
      if(node.style[key]&&!/url|var\(|@/i.test(node.style[key]))safe[key]=node.style[key]
    }
    for(const attr of Array.from(node.attributes))node.removeAttribute(attr.name)
    if(safe.cssText)node.style.cssText=safe.cssText
  }
  return '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;"><style>body{color:#182b46;font:16px/1.6 system-ui;overflow-wrap:anywhere}table{max-width:100%}</style>'+template.innerHTML
}
function formatted(text){
  return text.split(/(\*\*[^*\n]+\*\*|_[^_\n]+_|~~[^~\n]+~~)/g).map((v,i)=>{
    if(i%2===0)return v
    return v.startsWith("_")?<em key={i}>{v.slice(1,-1)}</em>:v.startsWith("*")?<strong key={i}>{v.slice(2,-2)}</strong>:<u key={i}>{v.slice(2,-2)}</u>
  })
}
export function Preview({d,hotel,guest="Alex",compact=false}){
  const [mobile,set]=useState(false)
  const fill=t=>personalize(t,hotel,guest)
  return <div className={s.preview}>
    {!compact&&<div className={s.row}><button aria-pressed={!mobile} onClick={()=>set(false)}>Escritorio</button><button aria-pressed={mobile} onClick={()=>set(true)}>Celular</button></div>}
    <div className={s.letter} data-mobile={mobile} style={{"--ink":tones[d.theme]||tones.navy}}>
      <div className={s.envelope}><strong>{fill(d.subject)||"Sin asunto"}</strong><small>{d.from} {d.sender&&"‹"+d.sender+"›"}</small><small>{fill(d.preview)}</small></div>
      <div className={s.brand}>{hotel}</div>
      {d.method==="blocks"&&<Postcard theme={d.theme}/>}
      <div className={s.copy}>{d.blocks.map(({kind,text,url},i)=>{
        const value=fill(text)
        if(kind==="html")return <iframe key={i} title="Vista previa HTML" sandbox="" referrerPolicy="no-referrer" srcDoc={frame(personalize(text,escapeText(hotel),escapeText(guest)))}/>
        if(kind==="line")return <hr key={i}/>
        if(kind==="button")return <div key={i} className={s.cta} title={url}>{value||"Botón"}</div>
        if(kind==="image")return <div key={i} className={s.pic} title={url}>{value||"Imagen externa"} · Vista protegida</div>
        if(kind==="title")return <h3 key={i}>{value}</h3>
        return <p key={i}>{formatted(value)}</p>
      })}</div>
      <div className={s.foot}>{hotel} · Preferencias de suscripción</div>
    </div>
  </div>
}
function Block({item,onChange,move,index,count,drop,remove}){
  const input=useRef(null),{kind,text}=item
  function wrap(token,word){
    const field=input.current,a=field.selectionStart,b=field.selectionEnd
    const value=word||token+(text.slice(a,b)||"texto")+token
    onChange({text:text.slice(0,a)+value+text.slice(b)})
    requestAnimationFrame(()=>{field.focus();field.setSelectionRange(a+value.length,a+value.length)})
  }
  return <div className={s.block} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const pos=e.dataTransfer.getData("application/x-hl-block");if(/^\d+$/.test(pos))drop(Number(pos),index)}}>
    <div className={s.row}><strong draggable onDragStart={e=>e.dataTransfer.setData("application/x-hl-block",String(index))}>{count>1?"⠿ ":""}{labels[kind]}</strong>
      {count>1&&<><button aria-label={"Subir bloque "+(index+1)} disabled={!index} onClick={()=>move(-1)}>↑</button>
        <button aria-label={"Bajar bloque "+(index+1)} disabled={index===count-1} onClick={()=>move(1)}>↓</button>
        <button aria-label={"Quitar bloque "+(index+1)} onClick={remove}>×</button></>}
    </div>
    {kind!=="line"&&<>
      <div className={s.row}>
        {kind==="text"&&<><button aria-label="Negrita" onClick={()=>wrap("**")}><b>N</b></button><button aria-label="Cursiva" onClick={()=>wrap("_")}><em>C</em></button><button aria-label="Subrayado" onClick={()=>wrap("~~")}><u>S</u></button></>}
        <button onClick={()=>wrap("","{{nombre}}")}>+ Nombre</button><button onClick={()=>wrap("","{{hotel}}")}>+ Hotel</button>
      </div>
      <textarea aria-label={kind==="image"?"Descripción de imagen":labels[kind]} ref={input} value={text} maxLength={kind==="html"?20000:3500} rows={kind==="html"?13:kind==="text"?5:2} onChange={e=>onChange({text:e.target.value})}/>
      {["image","button"].includes(kind)&&<input aria-label="URL del bloque" placeholder="https://" maxLength={512} value={item.url||""} onChange={e=>onChange({url:e.target.value})}/>}
    </>}
  </div>
}
export default function CampaignDesign({d,patch,hotel,templates,saveResource,busy}){
  const [page,set]=useState("gallery"),[editing,edit]=useState(false),[naming,name]=useState(false),[title,rename]=useState("")
  function choose(item){patch(design(item));edit(true)}
  function replace(blocks){patch({blocks})}
  async function reset(){
    if(!await confirmPms("Vas a quitar los bloques actuales de este borrador.",{title:"¿Restablecer el diseño?",accept:"Restablecer",danger:true}))return
    patch({blocks:[],method:""});edit(false);name(false)
  }
  if(!d.method)return <>
    <div className={s.tabs}>{[["own","Mis plantillas"],["gallery","Galería de plantillas"],["tools","Herramientas de diseño"]].map(([id,label])=><button key={id} aria-pressed={id===page} onClick={()=>set(id)}>{label}</button>)}</div>
    {page==="tools"?<div className={s.tiles}>{tools.map(([method,label,description],i)=>
      <div className={s.tile} key={method}><button onClick={()=>choose({method,theme:"navy",blocks:[{kind:method==="html"?"html":"text",text:""}]})}>
        <span className={s.glyph}>{["⊞","Aa","‹/›"][i]}</span><b>{label}</b><small>{description}</small>
      </button></div>)}</div>:page==="own"&&!templates.length?<p>Guardá un diseño como plantilla para reutilizarlo acá.</p>:<Gallery items={page==="own"?templates:gallery} choose={choose}/>}
  </>
  const sort=(from,to)=>replace(reorder(d.blocks,from,to))
  return <>
    <div className={s.row}><button onClick={reset}>Restablecer diseño</button><button onClick={()=>name(!naming)}>Guardar como plantilla</button><button className={s.primary} onClick={()=>edit(!editing)}>{editing?"Vista previa":"Editar contenido"}</button></div>
    {naming&&<div className={s.row}><input aria-label="Nombre de plantilla" placeholder="Nombre de plantilla" maxLength={100} value={title} onChange={e=>rename(e.target.value)}/><button disabled={!title.trim()||busy} onClick={async()=>{if(await saveResource("template",{name:title.trim(),...design(d)})){name(false);rename("")}}}>Guardar plantilla</button></div>}
    <div className={editing?s.dual:s.stack}>
      {editing&&<div className={s.stack}>
        <div className={s.swatches}>{Object.entries(tones).map(([t,color])=><button key={t} aria-label={"Color "+t} aria-pressed={d.theme===t} style={{background:color}} onClick={()=>patch({theme:t})}/>)}</div>
        {d.blocks.map((b,i)=><Block key={i} item={b} index={i} count={d.blocks.length} move={n=>sort(i,i+n)} drop={sort}
          remove={()=>replace(d.blocks.filter((_,j)=>i!==j))}
          onChange={value=>replace(d.blocks.map((block,j)=>i===j?{...block,...value}:block))}/>)}
        {d.method==="blocks"&&<div className={s.row}>{Object.entries(labels).filter(([k])=>k!=="html").map(([k,label])=><button key={k} disabled={d.blocks.length>=30} onClick={()=>replace([...d.blocks,{kind:k,text:""}])}>+ {label}</button>)}</div>}
        <small>Vista previa de ejemplo. Las imágenes externas, los enlaces y los scripts quedan inactivos. En HTML se muestran texto, estilos simples y tablas.</small>
      </div>}
      <Preview {...{d,hotel}}/>
    </div>
  </>
}
