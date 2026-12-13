"use client"

import{useEffect,useRef,useState}from"react"
import Link from"next/link"
import{createClient}from"@supabase/supabase-js"
import{safePmsNext}from"../../lib/safePmsNext.mjs"
import{readPasswordLink,verifyPasswordLink}from"../../lib/passwordLink.mjs"
import HospitalityShell from"../components/hospitality/HospitalityShell"
import ui from"../login/login.module.css"
import{MIN_PASSWORD_LENGTH,passwordRequirements,validNewPassword}from"../../lib/accessExperience.mjs"

const expired="El enlace no es válido o ya venció. Solicitá uno nuevo desde el inicio de sesión."
export default function ResetPasswordPage(){
 const[password,setPassword]=useState(""),[confirmPassword,setConfirmPassword]=useState(""),[message,setMessage]=useState(""),[kind,setKind]=useState(""),[loading,setLoading]=useState(false),[verifying,setVerifying]=useState(true),[account,setAccount]=useState(null),[completed,setCompleted]=useState(false),[next,setNext]=useState("/pms-next");
 const[showPassword,setShowPassword]=useState(false),[showConfirm,setShowConfirm]=useState(false)
 const requirements=passwordRequirements(password)
 const client=useRef(null),verification=useRef(null),saving=useRef(false);
 useEffect(()=>{
  let active=true;
  if(!verification.current){
   const link=readPasswordLink(window.location.href);setNext(safePmsNext(link.next));window.history.replaceState(window.history.state,"",link.cleanPath);
   verification.current=(async()=>{if(link.kind==="invalid")return null;const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;if(!url||!key)throw Error("auth configuration");client.current=createClient(url,key,{auth:{storageKey:"hl-password-link",persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});return verifyPasswordLink(client.current.auth,link)})();
  }
  verification.current.then(result=>{if(!active)return;setAccount(result);if(!result){setMessage(expired);setKind("error")}}).catch(()=>{if(active){setMessage("No pudimos validar el enlace. Volvé a solicitarlo e intentá nuevamente.");setKind("error")}}).finally(()=>{if(active)setVerifying(false)});
  return()=>{active=false};
 },[]);
 async function changePassword(e){
  e.preventDefault();if(saving.current||!account||!client.current)return;setMessage("");setKind("");
  if(!validNewPassword(password)){setMessage("Completá todos los requisitos de tu nueva contraseña.");setKind("error");return}
  if(password!==confirmPassword){setMessage("Las contraseñas no coinciden.");setKind("error");return}
  saving.current=true;setLoading(true);
  try{const auth=client.current.auth;const verified=await auth.getUser();if(verified.error||verified.data?.user?.id!==account.id){setAccount(null);setMessage(expired);setKind("error");return}const{error}=await auth.updateUser({password});if(error){setMessage("No pudimos guardar la contraseña. Verificá los requisitos o solicitá otro enlace.");setKind("error");return}setCompleted(true);setAccount(null);setPassword("");setConfirmPassword("");setMessage("Contraseña guardada. Iniciá sesión para continuar.");setKind("success");try{await auth.signOut({scope:"local"})}catch{} }catch{setMessage("No pudimos conectarnos. Intentá nuevamente.");setKind("error")}finally{saving.current=false;setLoading(false)}
 }
 const loginHref="/login?relogin=1&next="+encodeURIComponent(next);
 return <HospitalityShell eyebrow={account?.type==="invite"?"BIENVENIDO A HABITACIÓN LLENA":"RECUPERAR ACCESO"} title={verifying?"Verificando tu enlace.":completed?"Acceso actualizado.":account?.type==="invite"?"Creá tu contraseña.":account?"Elegí una nueva contraseña.":"Necesitás un nuevo enlace."} copy={verifying?"Estamos validando el enlace de forma segura.":completed?"Tu nueva contraseña ya quedó guardada.":account?"Configurá el acceso a tu cuenta hotelera.":"Volvé al inicio de sesión para solicitar instrucciones."} productLabel="Gestión hotelera" sceneEyebrow="HABITACIÓN LLENA · ACCESO SEGURO" compact>
 {verifying?<div role="status" className={ui.message}>Validando enlace…</div>:account?<form onSubmit={changePassword} className={ui.form} aria-busy={loading}>
 {account.email&&<p className={ui.bottom}>Cuenta: <strong>{account.email}</strong></p>}
 <div className={ui.field}><label htmlFor="new-password">Nueva contraseña</label><div className={ui.password}><input id="new-password" type={showPassword?"text":"password"} required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Creá una contraseña segura" disabled={loading}/><button type="button" className={ui.reveal} aria-pressed={showPassword} onClick={()=>setShowPassword(v=>!v)} disabled={loading}>{showPassword?"Ocultar":"Mostrar"}</button></div></div>
 <ul className={ui.requirements} aria-label="Requisitos de contraseña">{requirements.map(rule=><li key={rule.id} data-ok={rule.ok}><span aria-hidden="true">{rule.ok?"✓":"○"}</span>{rule.label}<span className={ui.srOnly}>{rule.ok?"Cumplido":"Pendiente"}</span></li>)}</ul>
 <div className={ui.field}><label htmlFor="confirm-password">Repetir contraseña</label><div className={ui.password}><input id="confirm-password" type={showConfirm?"text":"password"} required autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder="Repetí tu contraseña" disabled={loading}/><button type="button" className={ui.reveal} aria-pressed={showConfirm} onClick={()=>setShowConfirm(v=>!v)} disabled={loading}>{showConfirm?"Ocultar":"Mostrar"}</button></div></div>
 {confirmPassword&&password!==confirmPassword&&<p className={ui.match}>Las contraseñas no coinciden.</p>}
 {message&&<div role="alert" className={ui.message+" "+ui.error}>{message}</div>}
 <button className={ui.submit} disabled={loading||!validNewPassword(password)||password!==confirmPassword}>{loading?"Actualizando acceso…":account.type==="invite"?"Crear mi contraseña":"Guardar nueva contraseña"}</button>
 </form>:<><div role={completed?"status":"alert"} className={ui.message+" "+(kind==="success"?ui.success:ui.error)}>{message}</div><Link href={loginHref} className={ui.submit} style={{display:"grid",placeItems:"center",textDecoration:"none",marginTop:15}}>Volver a iniciar sesión</Link></>}
 {account&&!loading&&<p className={ui.bottom}><Link href={loginHref}>Cancelar y volver al inicio de sesión</Link></p>}
 </HospitalityShell>
}
