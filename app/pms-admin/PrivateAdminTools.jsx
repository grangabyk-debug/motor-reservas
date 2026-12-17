"use client"
import{useEffect,useRef,useState}from"react"
import{createPortal}from"react-dom"
import{supabase}from"../../lib/supabase"
import AdminWorkTools from"./AdminWorkTools"
import{AdminTeamProvider}from"./AdminTeam"
import{CommercialRequestContext,useCommercialRequestMonitor}from"./CommercialRequestInbox"
import"./admin-glass.css"
function ToolsHost({propertyId,properties,hotel}){
 return createPortal(<div className="hl-admin-tools-host" data-hotel={hotel?"true":"false"}><AdminWorkTools propertyId={propertyId} properties={properties}/></div>,document.body)
}
function HotelTools(props){const inbox=useCommercialRequestMonitor(true);return <CommercialRequestContext.Provider value={inbox}><AdminTeamProvider><ToolsHost {...props} hotel/></AdminTeamProvider></CommercialRequestContext.Provider>}
export default function PrivateAdminTools({userId,propertyId,properties=[],hotel=false}){
 const[verified,setVerified]=useState(null),verifiedRef=useRef(null)
 useEffect(()=>{verifiedRef.current=verified},[verified])
 useEffect(()=>{let alive=true,seq=0;let pending=0;async function verify(){if(!alive||pending===seq&&pending!==0)return;const n=++seq;pending=n;try{const{data,error}=await supabase.auth.getUser();if(error||!data?.user?.id||(userId&&data.user.id!==userId)){if(alive&&n===seq)setVerified(null);return}const uid=data.user.id,result=await supabase.rpc("hl_is_internal_team");if(alive&&n===seq)setVerified(!result.error&&result.data===true?uid:null)}catch{if(alive&&n===seq)setVerified(null)}finally{if(pending===n)pending=0}}verify();const subscription=supabase.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT"||event==="USER_UPDATED"||event==="SIGNED_IN"){seq++;if(event!=="SIGNED_IN"||session?.user?.id!==verifiedRef.current)setVerified(null);if(session?.user)setTimeout(()=>{if(alive)verify()},0)}}).data.subscription;const timer=setInterval(verify,30000);window.addEventListener("focus",verify);return()=>{alive=false;seq++;subscription.unsubscribe();clearInterval(timer);window.removeEventListener("focus",verify)}},[userId])
 if(!verified||(userId&&verified!==userId))return null
 return hotel?<HotelTools key={verified} propertyId={propertyId} properties={properties}/>:<ToolsHost key={verified} propertyId={propertyId} properties={properties}/>
}
