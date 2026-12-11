"use client"
import{useEffect,useLayoutEffect,useRef,useState}from"react"
import{createPortal}from"react-dom"
import{supabase}from"../../lib/supabase"
import AdminWorkTools from"./AdminWorkTools"
import{AdminTeamProvider}from"./AdminTeam"
import{CommercialRequestContext,useCommercialRequestMonitor}from"./CommercialRequestInbox"
import"./admin-glass.css"
function ToolsHost({propertyId,properties,hotel}){
 const host=useRef(null)
 useLayoutEffect(()=>{const el=document.querySelector("[data-internal-tools-sidebar]");const update=()=>{const r=el?.getBoundingClientRect(),left=window.innerWidth<=760?8:Math.max(8,Math.round(r?.right||0)+8);host.current?.style.setProperty("--tool-left",left+"px")};update();const ro=new ResizeObserver(update);if(el)ro.observe(el);window.addEventListener("resize",update);return()=>{ro.disconnect();window.removeEventListener("resize",update)}},[])
 return createPortal(<div ref={host} className="hl-admin-tools-host" data-hotel={hotel?"true":"false"}><AdminWorkTools propertyId={propertyId} properties={properties}/></div>,document.body)
}
function HotelTools(props){const inbox=useCommercialRequestMonitor(true);return <CommercialRequestContext.Provider value={inbox}><AdminTeamProvider><ToolsHost {...props} hotel/></AdminTeamProvider></CommercialRequestContext.Provider>}
export default function PrivateAdminTools({userId,propertyId,properties=[],hotel=false}){
 const[verified,setVerified]=useState(null)
 useEffect(()=>{let alive=true,seq=0;async function verify(){const n=++seq;try{const{data,error}=await supabase.auth.getUser();if(error||!data?.user?.id||(userId&&data.user.id!==userId)){if(alive&&n===seq)setVerified(null);return}const uid=data.user.id,result=await supabase.rpc("hl_is_internal_team");if(alive&&n===seq)setVerified(!result.error&&result.data===true?uid:null)}catch{if(alive&&n===seq)setVerified(null)}}verify();const subscription=supabase.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT"||event==="USER_UPDATED"||event==="SIGNED_IN"){seq++;setVerified(null);if(session?.user)setTimeout(()=>{if(alive)verify()},0)}}).data.subscription;const timer=setInterval(verify,30000);window.addEventListener("focus",verify);return()=>{alive=false;seq++;subscription.unsubscribe();clearInterval(timer);window.removeEventListener("focus",verify)}},[userId])
 if(!verified||(userId&&verified!==userId))return null
 return hotel?<HotelTools key={verified} propertyId={propertyId} properties={properties}/>:<ToolsHost key={verified} propertyId={propertyId} properties={properties}/>
}
