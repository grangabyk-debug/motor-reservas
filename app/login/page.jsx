"use client"

import {useEffect,useRef,useState} from "react"
import {supabase} from "../../lib/supabase"
import {safePmsNext} from "../../lib/safePmsNext.mjs"
import {platformLoginDestination} from "../../lib/platformAdminAccess.mjs"
import ui from "./login.module.css"
import {validAccessEmail,readRememberedEmail,saveRememberedEmail} from "../../lib/accessExperience.mjs"

const PMS_HOME="/pms-next"
const qa=process.env.NEXT_PUBLIC_HL_INTERNAL_QA==="1"
function safeNext(){return typeof window==="undefined"?"":safePmsNext(new URL(window.location.href).searchParams.get("next"),"")}
const loginDestination=()=>platformLoginDestination(supabase,safeNext(),qa)
function Brand(){return <a href="/" className={ui.brand} aria-label="Habitación Llena, inicio"><img src="/logo-habitacion-llena.png" width="42" height="42" alt="" style={{borderRadius:10}}/><span>Habitación Llena<small>Gestión hotelera</small></span></a>}

export default function LoginPage(){
 const[email,setEmail]=useState(""),[password,setPassword]=useState(""),[visible,setVisible]=useState(false),[message,setMessage]=useState(""),[kind,setKind]=useState(""),[loading,setLoading]=useState(false),[recovering,setRecovering]=useState(false)
 const[remember,setRemember]=useState(false),[mode,setMode]=useState("login"),[requested,setRequested]=useState(false)
 const pending=useRef(false)
 useEffect(()=>{try{const saved=readRememberedEmail(window.localStorage);if(saved){setEmail(saved);setRemember(true)}}catch{}},[])
 useEffect(()=>{if(new URL(window.location.href).searchParams.get("relogin")==="1")return;let active=true;supabase.auth.getUser().then(async({data})=>{if(active&&data?.user&&!pending.current){const destination=await loginDestination();if(active&&!pending.current)location.replace(destination)}}).catch(()=>{});return()=>{active=false}},[])
 async function login(e){
  e.preventDefault();if(pending.current)return;pending.current=true;setMessage("");setLoading(true)
  try{
   const{data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password})
   if(error||!data?.user){setMessage(error?.message==="Invalid login credentials"?"Email o contraseña incorrectos.":"No pudimos iniciar sesión. Revisá tus datos o intentá nuevamente.");setKind("error");return}
   try{window.sessionStorage.removeItem("hl:pms:boot:"+data.user.id);const prefix="hl:pms:setup-reminder:"+data.user.id+":";for(let i=sessionStorage.length-1;i>=0;i--){const key=sessionStorage.key(i);if(key?.startsWith(prefix))sessionStorage.removeItem(key)}}catch{}
   try{saveRememberedEmail(window.localStorage,email,remember)}catch{}
   location.replace(await loginDestination());return
  }catch{setMessage("No pudimos conectarnos. Revisá tu conexión e intentá nuevamente.");setKind("error")}
  finally{pending.current=false;setLoading(false)}
 }
 function changeMode(nextMode){setMode(nextMode);setMessage("");setKind("");setRequested(false);setPassword("");setVisible(false)}
 async function recover(e){
  e.preventDefault();
  if(pending.current||qa)return;setMessage("");const clean=email.trim()
  if(!validAccessEmail(clean)){setMessage("Ingresá un email válido para recuperar tu acceso.");setKind("error");return}
  pending.current=true;setRecovering(true)
  try{const resetUrl=new URL("/reset-password",location.origin),next=safeNext();if(next&&next!==PMS_HOME)resetUrl.searchParams.set("next",next);const{error}=await supabase.auth.resetPasswordForEmail(clean,{redirectTo:resetUrl.toString()});if(error)throw error;setMessage("Si el email está registrado, recibirás las instrucciones para recuperar tu acceso. Revisá también spam.");setKind("success");setRequested(true)}
  catch{setMessage("No pudimos solicitar la recuperación. Intentá nuevamente en unos minutos.");setKind("error")}
  finally{pending.current=false;setRecovering(false)}
 }
 const busy=loading||recovering
 return <main className={ui.page}>
  <section className={ui.access}><div className={ui.content}><Brand/><div className={ui.card}><header className={ui.heading}><h1>{mode==="recovery"?"Recuperá tu acceso":"Iniciá sesión"}</h1><p>{mode==="recovery"?"Ingresá el correo de tu cuenta. Te enviaremos un enlace para crear una nueva contraseña.":qa?"Entorno interno de pruebas.":"Usá el correo de tu cuenta de Habitación Llena."}</p></header>
   <form onSubmit={mode==="recovery"?recover:login} className={ui.form} aria-busy={busy}><label className={ui.field}>Correo electrónico<input type="email" required autoComplete="username" value={email} onChange={e=>{setEmail(e.target.value);setRequested(false);setMessage("")}} placeholder="nombre@alojamiento.com" inputMode="email" autoCapitalize="none" spellCheck={false} disabled={busy}/></label>
   {mode==="login"&&<><div className={ui.field}><label htmlFor="hl-password">Contraseña</label><div className={ui.password}><input id="hl-password" type={visible?"text":"password"} required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Tu contraseña" disabled={busy}/><button type="button" className={ui.reveal} onClick={()=>setVisible(v=>!v)} aria-pressed={visible} disabled={busy}>{visible?"Ocultar":"Mostrar"}</button></div></div>
   <div className={ui.loginOptions}><label className={ui.remember}><input type="checkbox" checked={remember} disabled={busy} onChange={e=>{setRemember(e.target.checked);if(!e.target.checked)try{saveRememberedEmail(window.localStorage,"",false)}catch{}}}/>Recordar mi correo</label>{!qa&&<button type="button" className={ui.forgot} onClick={()=>changeMode("recovery")} disabled={busy}>¿Olvidaste tu contraseña?</button>}</div></>}
   {message&&<div role={kind==="error"?"alert":"status"} className={ui.message+" "+(kind==="error"?ui.error:ui.success)}>{message}</div>}
   <button className={ui.submit} disabled={busy||(mode==="recovery"&&requested)}>{mode==="recovery"?(recovering?"Enviando…":requested?"Solicitud enviada":"Enviar enlace de recuperación"):(loading?"Preparando tu hotel…":"Ingresar al PMS")}</button>
   {mode==="recovery"?<button type="button" className={ui.forgot} onClick={()=>changeMode("login")} disabled={busy}>Volver a iniciar sesión</button>:!qa&&<p className={ui.signup}>¿Todavía no tenés cuenta? <a href="/registro">Solicitá acceso</a></p>}</form></div>
   <footer className={ui.footer}><a href="/">Volver a la web</a><span>Habitación Llena · Gestión hotelera</span></footer>
  </div></section>
  <aside className={ui.photo} aria-label="Conocé el PMS"><div className={ui.photoCopy}><span>Habitación Llena · Planning</span><h2>Las llegadas y salidas del día, a la vista.</h2><p>Consultá qué habitaciones se liberan y cuándo llegan los próximos huéspedes.</p><a href="/#recorrido-pms">Ver recorrido del PMS</a></div><img src="/marketing/planning-demo-v3.webp" alt="Ejemplo del calendario de reservas con datos de demostración" width="1440" height="900" loading="lazy"/></aside>
 </main>
}
