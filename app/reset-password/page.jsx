"use client"

import{useEffect,useRef,useState}from"react"
import Link from"next/link"
import{createClient}from"@supabase/supabase-js"
import{safePmsNext}from"../../lib/safePmsNext.mjs"
import{readPasswordLink,verifyPasswordLink}from"../../lib/passwordLink.mjs"
import HospitalityShell from"../components/hospitality/HospitalityShell"
import ui from"../login/login.module.css"

const expired="El enlace no es válido o ya venció. Solicitá uno nuevo desde el inicio de sesión."
export default function ResetPasswordPage(){
 const[password,setPassword]=useState(""),[confirmPassword,setConfirmPassword]=useState(""),[message,setMessage]=useState(""),[kind,setKind]=useState(""),[loading,setLoading]=useState(false),[verifying,setVerifying]=useState(true),[account,setAccount]=useState(null),[completed,setCompleted]=useState(false),[next,setNext]=useState("/pms-next");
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
  if(password.length<8){setMessage("Usá una contraseña de al menos 8 caracteres.");setKind("error");return}
  if(password!==confirmPassword){setMessage("Las contraseñas no coinciden.");setKind("error");return}
  saving.current=true;setLoading(true);
  try{const auth=client.current.auth;const verified=await auth.getUser();if(verified.error||verified.data?.user?.id!==account.id){setAccount(null);setMessage(expired);setKind("error");return}const{error}=await auth.updateUser({password});if(error){setMessage("No pudimos guardar la contraseña. Verificá los requisitos o solicitá otro enlace.");setKind("error");return}setCompleted(true);setAccount(null);setPassword("");setConfirmPassword("");setMessage("Contraseña guardada. Iniciá sesión para continuar.");setKind("success");try{await auth.signOut({scope:"local"})}catch{} }catch{setMessage("No pudimos conectarnos. Intentá nuevamente.");setKind("error")}finally{saving.current=false;setLoading(false)}
 }
 const loginHref="/login?relogin=1&next="+encodeURIComponent(next);
 return <HospitalityShell eyebrow={account?.type==="invite"?"BIENVENIDO A HABITACIÓN LLENA":"RECUPERAR ACCESO"} title={verifying?"Verificando tu enlace.":completed?"Acceso actualizado.":account?.type==="invite"?"Creá tu contraseña.":account?"Elegí una nueva contraseña.":"Necesitás un nuevo enlace."} copy={verifying?"Estamos validando el enlace de forma segura.":completed?"Tu nueva contraseña ya quedó guardada.":account?"Configurá el acceso a tu cuenta hotelera.":"Volvé al inicio de sesión para solicitar instrucciones."} productLabel="Gestión hotelera" sceneEyebrow="HABITACIÓN LLENA · ACCESO SEGURO" compact>
 {verifying?<div role="status" className={ui.message}>Validando enlace…</div>:account?<form onSubmit={changePassword} className={ui.form} aria-busy={loading}>
 {account.email&&<p className={ui.bottom}>Cuenta: <strong>{account.email}</strong></p>}
 <label className={ui.field}>Nueva contraseña<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Mínimo 8 caracteres" disabled={loading}/></label>
 <label className={ui.field}>Repetir contraseña<input type="password" required minLength={8} autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder="Repetí tu contraseña" disabled={loading}/></label>
 {message&&<div role="alert" className={ui.message+" "+ui.error}>{message}</div>}
 <button className={ui.submit} disabled={loading}>{loading?"Actualizando acceso…":"Guardar nueva contraseña"}</button>
 </form>:<><div role={completed?"status":"alert"} className={ui.message+" "+(kind==="success"?ui.success:ui.error)}>{message}</div><Link href={loginHref} className={ui.submit} style={{display:"grid",placeItems:"center",textDecoration:"none",marginTop:15}}>Volver a iniciar sesión</Link></>}
 {account&&!loading&&<p className={ui.bottom}><Link href={loginHref}>Cancelar y volver al inicio de sesión</Link></p>}
 </HospitalityShell>
}
