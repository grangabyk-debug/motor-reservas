"use client"
import{confirmLeave,useUnsavedPageGuard}from"./core/SaveChanges"
import{discardWorkspace}from"./core/editState.mjs"

import{useCallback,useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../lib/supabase"
import PmsSidebar from"./components/shell/PmsSidebar"
import PrivateAdminTools from"../pms-admin/PrivateAdminTools"
import PmsTopbar from"./components/shell/PmsTopbar"
import StarterAssistantHost from"./components/system/StarterAssistantHost"
import PmsMobileNav from"./components/shell/PmsMobileNav"
import PmsBootScreen from"./components/boot/PmsBootScreen"
import PmsUpdateNotice from"./components/system/PmsUpdateNotice"
import ReservationReturnBar from"./components/system/ReservationReturnBar"
import PmsGlobalSearch from"./components/system/PmsGlobalSearch"
import PmsToastHost from"./components/system/PmsToastHost"
import PaymentAlertWatcher from"./components/system/PaymentAlertWatcher"
import PmsNotificationCenter from"./components/system/PmsNotificationCenter"
import DashboardWorkspace from"./features/dashboard/DashboardWorkspace"
import PortfolioWorkspace from"./features/portfolio/PortfolioWorkspace"
import PlanningWorkspace from"./features/planning/PlanningWorkspace"
import ReservationsWorkspace from"./features/reservations/ReservationsWorkspace"
import QuotesWorkspace from"./features/quotes/QuotesWorkspace"
import GuestsWorkspace from"./features/guests/GuestsWorkspace"
import MessagesWorkspace from"./features/messages/MessagesWorkspace"
import OperationsWorkspace from"./features/operations/OperationsWorkspace"
import HousekeepingWorkspace from"./features/housekeeping/HousekeepingWorkspace"
import InventoryWorkspace from"./features/inventory/InventoryWorkspace"
import ServicesWorkspace from"./features/services/ServicesWorkspace"
import RatesWorkspace from"./features/rates/RatesWorkspace"
import FinanceWorkspace from"./features/finance/FinanceWorkspace"
import DailyCashWorkspace from"./features/finance/DailyCashWorkspace"
import DailyControlWorkspace from"./features/reception/DailyControlWorkspace"
import OnlinePaymentsPanel from"./features/finance/OnlinePaymentsPanel"
import GrowthWorkspace from"./features/growth/GrowthWorkspace"
import RevenueWorkspace from"./features/revenue/RevenueWorkspace"
import IntelligenceWorkspace from"./features/intelligence/IntelligenceWorkspace"
import StaffWorkspace from"./features/staff/StaffWorkspace"
import SettingsWorkspace from"./features/settings/SettingsWorkspace"
import SubscriptionWorkspace from"./features/settings/SubscriptionWorkspace"
import ReportsWorkspace from"./features/reports/ReportsWorkspace"
import ReceptionReportsWorkspace from"./features/reports/ReceptionReportsWorkspace"
import AuditWorkspace from"./features/audit/AuditWorkspace"
import IntegrationsWorkspace from"./features/integrations/IntegrationsWorkspace"
import ChannelManagerWorkspace from"./features/integrations/ChannelManagerWorkspace"
import WebsitePanel from"./features/integrations/WebsitePanel"
import DirectBookingPanel from"./features/integrations/DirectBookingPanel"
import HelpWorkspace from"./features/help/HelpWorkspace"
import SupportWorkspace from"./features/support/SupportWorkspace"
import HotelSupportDock,{useHotelSupportAlerts}from"./features/support/HotelSupportDock"
import OnboardingWorkspace from"./features/onboarding/OnboardingWorkspace"
import{setupStatus}from"./core/setupRequirements.mjs"
import usePmsSession from"./core/usePmsSession"
import usePropertyFeatureFlags from"./core/usePropertyFeatureFlags"
import{canOpenView,getAllowedViews,NAV_LABELS,VIEW_DESCRIPTIONS}from"./core/navigation"
import{relatedViewItems}from"./core/publicLaunchMenu.mjs"
import{persistTheme,readTheme}from"./core/theme"
import s from"./pms-next.module.css"
import visual from"./pms-visual-system.module.css"
import glass from"./components/shell/pmsGlassShell.module.css"

function AccessGate({status,error}){const unauth=status==="unauthenticated";return <div className={`${s.app} ${visual.system}`} data-theme="light"><div className={s.accessGate}><div className={s.accessCard}><span className={s.brandMark}>HL</span><small>HABITACIÓN LLENA</small><h1>{unauth?"Iniciá sesión":"No pudimos abrir el PMS"}</h1><p>{unauth?"Ingresá con tu cuenta para acceder únicamente a las propiedades que tenés autorizadas.":status==="no-property"?"Tu usuario no tiene ninguna propiedad habilitada todavía.":error||"Revisá la conexión y volvé a intentar."}</p>{unauth&&<a href="/login">Ir a iniciar sesión</a>}{status==="error"&&<button type="button" onClick={()=>window.location.reload()}>Reintentar</button>}</div></div></div>}
function LinkedWorkspace({view,allowedViews,onNavigate,children}){
 const items=relatedViewItems(view,allowedViews),guestArea=["guests","messages","requests","integrationmessages"].includes(view),webArea=["directbooking","website","integrationpayments"].includes(view);
 if(!items.length)return children;
 return <><nav aria-label="Secciones relacionadas" className={s.relatedNav}>{items.map(([id,label])=><button key={id} type="button" aria-current={view===id?"page":undefined} onClick={()=>onNavigate(id)}>{label}</button>)}</nav>{guestArea&&<p className={s.relatedNote}>Comunicaciones y peticiones de huéspedes. Para contactar a Habitación Llena, usá Ayuda y soporte.</p>}{webArea&&<p className={s.relatedNote}>Tu canal de venta directa. Guardá los cambios antes de pasar a otra sección.</p>}{children}</>
}
// The first-run guide uses the same saved-data checks as Puesta en marcha.
function DashboardSetupEntry({propertyId,property,userId,onNavigate}){
  const[progress,setProgress]=useState(null)
  const opened=useRef(false)
  useEffect(()=>{
    if(!propertyId||!userId)return
    let alive=true
    const key="hl:pms:setup-opened:"+userId+":"+propertyId
    async function load(){
      try{
        const[rooms,settings,members,identity]=await Promise.all([
          supabase.from("habitaciones").select("id,nombre,tipo,precio,capacidad,activa").eq("property_id",propertyId),
          supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle(),
          supabase.from("property_members").select("user_id,role").eq("property_id",propertyId),
          supabase.from("properties").select("id,name,city").eq("id",propertyId).maybeSingle()
        ])
        if(!alive)return
        if([rooms,settings,members,identity].some(r=>r.error))throw Error("setup unavailable")
        const checks=Object.values(setupStatus({rooms:rooms.data||[],settings:settings.data?.settings||{},members:members.data||[],identity:identity.data}))
        const done=checks.filter(Boolean).length
        if(done===checks.length){setProgress(null);return}
        const created=Date.parse(property?.created_at||"")
        const firstRun=!checks[1]||(Number.isFinite(created)&&Date.now()-created<30*86400000)
        if(!firstRun){setProgress(null);return}
        setProgress({done,total:checks.length})
        let seen=opened.current
        try{seen=seen||sessionStorage.getItem(key)==="1"}catch{}
        const current=new URL(location.href).searchParams.get("view")||"dashboard"
        if(!seen&&current==="dashboard"){
          opened.current=true
          try{sessionStorage.setItem(key,"1")}catch{}
          onNavigate("onboarding",{historyMode:"replace",restoreScroll:false})
        }
      }catch{if(alive)setProgress(null)}
    }
    load()
    return()=>{alive=false}
  },[propertyId,userId,property?.created_at,onNavigate])
  if(!progress)return null
  return <aside aria-label="Puesta en marcha pendiente" style={{margin:"14px 16px 0",padding:"12px 16px",display:"flex",gap:12,flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",border:"1px solid var(--line)",borderRadius:12,background:"var(--panelSolid)",color:"var(--text)"}}><div><b>Terminá de configurar tu hotel</b><div style={{fontSize:12,color:"var(--muted)",marginTop:4}}>{progress.done} de {progress.total} pasos obligatorios completos.</div></div><button type="button" onClick={()=>onNavigate("onboarding")} style={{padding:"9px 14px",border:0,borderRadius:8,background:"#ffcf71",color:"#142338",fontWeight:800,cursor:"pointer"}}>Continuar puesta en marcha</button></aside>
}
function WorkspacePane({id,active,mounted,children}){if(!mounted)return null;return <div className={s.workspacePane} data-workspace={id} hidden={!active} aria-hidden={!active}>{children}</div>}

export default function PmsNextApp({buildId="local"}){
  useUnsavedPageGuard();
  const[view,setView]=useState("dashboard"),[mountedViews,setMountedViews]=useState(()=>new Set(["dashboard"])),[theme,setTheme]=useState("light"),[bootChecked,setBootChecked]=useState(false),[bootDone,setBootDone]=useState(false),[reservationFocus,setReservationFocus]=useState(null),[reservationListVersion,setReservationListVersion]=useState(0),[cashReservationFocus,setCashReservationFocus]=useState(null),[newReservationRequest,setNewReservationRequest]=useState(0),[searchOpen,setSearchOpen]=useState(false),[messageUnread,setMessageUnread]=useState(0),[notificationsOpen,setNotificationsOpen]=useState(false),[notificationCount,setNotificationCount]=useState(0)
  const viewRef=useRef("dashboard"),scrollPositions=useRef({}),session=usePmsSession(),[discardVersions,setDiscardVersions]=useState({})
  const featureState=usePropertyFeatureFlags(session.propertyId)
  const[verifiedAdminId,setVerifiedAdminId]=useState(null)
  const platformAdmin=Boolean(session.status==="ready"&&session.user?.id&&verifiedAdminId===session.user.id)
  useEffect(()=>{setVerifiedAdminId(null);if(session.status!=="ready"||!session.user?.id)return;let alive=true,sequence=0;const uid=session.user.id;const verify=async()=>{const request=++sequence;try{const{data,error}=await supabase.rpc("hl_is_platform_admin");if(alive&&request===sequence)setVerifiedAdminId(!error&&data===true?uid:null)}catch{if(alive&&request===sequence)setVerifiedAdminId(null)}};verify();const visible=()=>{if(document.visibilityState==="visible")verify()};window.addEventListener("focus",verify);document.addEventListener("visibilitychange",visible);const timer=window.setInterval(verify,60000);return()=>{alive=false;window.clearInterval(timer);window.removeEventListener("focus",verify);document.removeEventListener("visibilitychange",visible)}},[session.status,session.user?.id])
  const rolePermissions=useMemo(()=>featureState.settings?.role_permissions||{},[featureState.settings])
  const role=session.property?.role||"member"
  const allowedViews=useMemo(()=>getAllowedViews(role,featureState.flags,rolePermissions),[role,featureState.flags,rolePermissions])
  const allowedSet=useMemo(()=>new Set(allowedViews),[allowedViews])
  const [supportFocus,setSupportFocus]=useState(null),[dailyFocus,setDailyFocus]=useState(null)
  const supportAlerts=useHotelSupportAlerts(session.propertyId,session.user?.id,session.status==="ready"&&allowedSet.has("support"))
  useEffect(()=>setTheme(readTheme()),[])
  useEffect(()=>{const handler=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();setSearchOpen(true)}else if(e.key==="Escape")setNotificationsOpen(false)};window.addEventListener("keydown",handler);return()=>window.removeEventListener("keydown",handler)},[])
  useEffect(()=>{if(typeof document==="undefined")return;const html=document.documentElement,body=document.body,previousHtmlOverflow=html.style.overflow,previousBodyOverflow=body.style.overflow;if(view==="planning"){html.style.overflow="hidden";body.style.overflow="hidden"}else{html.style.overflow=previousHtmlOverflow;body.style.overflow=previousBodyOverflow}return()=>{html.style.overflow=previousHtmlOverflow;body.style.overflow=previousBodyOverflow}},[view])
  useEffect(()=>{if(session.status!=="ready")return;const key=`hl:pms:boot:${session.user?.id||"session"}`;try{setBootDone(window.sessionStorage.getItem(key)==="1")}catch{setBootDone(false)}setBootChecked(true)},[session.status,session.user?.id])
  const completeBoot=useCallback(()=>{const key=`hl:pms:boot:${session.user?.id||"session"}`;try{window.sessionStorage.setItem(key,"1")}catch{}setBootDone(true)},[session.user?.id])
  const activateView=useCallback((requested,{historyMode="push",restoreScroll=true,reservationId=null,cashReservationId=null,dailyTab=null}={})=>{const next=canOpenView(role,requested,featureState.flags,rolePermissions)?requested:"dashboard";const previous=viewRef.current;let discarded=false;if((next!==previous||next==="reservations"&&historyMode!=="replace")&&historyMode!=="replace"&&!confirmLeave(previous,()=>{discarded=true})){if(historyMode==="none"){const url=new URL(location.href);url.searchParams.set("view",previous);history.replaceState({pmsView:previous},"",url)}return false}if(discarded&&previous===next)setDiscardVersions(v=>({...v,[previous]:(v[previous]||0)+1}));if(next==="dailycontrol"&&["visitors","vehicles","luggage"].includes(dailyTab))setDailyFocus({tab:dailyTab,nonce:Date.now()});const openReservationList=next==="reservations"&&reservationId==null;if(next==="reservations"){setReservationFocus(reservationId!=null?Number(reservationId):null);if(openReservationList)setReservationListVersion(value=>value+1)}if(next==="dailycash"&&cashReservationId!=null)setCashReservationFocus(Number(cashReservationId));if(typeof window!=="undefined")scrollPositions.current[viewRef.current]=window.scrollY;viewRef.current=next;setMountedViews(current=>discardWorkspace(current,previous,next,discarded));setView(next);if(typeof window!=="undefined"){const url=new URL(window.location.href);url.searchParams.set("view",next);if(next==="dailycontrol"&&["visitors","vehicles","luggage"].includes(dailyTab))url.searchParams.set("daily_tab",dailyTab);else if(next!=="dailycontrol")url.searchParams.delete("daily_tab");if(next==="reservations"){if(openReservationList)url.searchParams.delete("reservation");else url.searchParams.set("reservation",String(reservationId))}if(next==="dailycash"&&cashReservationId!=null)url.searchParams.set("cash_reservation",String(cashReservationId));else if(next!=="dailycash"||cashReservationId==null)url.searchParams.delete("cash_reservation");if(historyMode==="replace")window.history.replaceState({pmsView:next},"",url);else if(historyMode==="push")window.history.pushState({pmsView:next},"",url);if(openReservationList)requestAnimationFrame(()=>window.scrollTo({top:0,left:0,behavior:"auto"}));else if(restoreScroll)requestAnimationFrame(()=>window.scrollTo({top:scrollPositions.current[next]||0,behavior:"auto"}))}},[role,featureState.flags,rolePermissions])
  const startNewReservation=useCallback(()=>{if(viewRef.current==="planning"&&!confirmLeave("planning",()=>setDiscardVersions(v=>({...v,planning:(v.planning||0)+1}))))return;if(activateView("planning")===false)return;if(typeof window!=="undefined"&&session.propertyId)try{window.localStorage.removeItem(`hl:pms-next:reservation-draft:${session.propertyId}`)}catch{}setNewReservationRequest(value=>value+1)},[activateView,session.propertyId])
  useEffect(()=>{if(typeof window==="undefined"||session.status!=="ready"||featureState.status==="loading")return;const initialUrl=new URL(window.location.href),initial=initialUrl.searchParams.get("view")||"dashboard",cashId=Number(initialUrl.searchParams.get("cash_reservation"))||null;activateView(initial,{historyMode:"replace",restoreScroll:false,cashReservationId:cashId,dailyTab:initialUrl.searchParams.get("daily_tab"),reservationId:initial==="reservations"?Number(initialUrl.searchParams.get("reservation"))||null:null});const onPopState=()=>{const url=new URL(window.location.href),next=url.searchParams.get("view")||"dashboard",nextCash=Number(url.searchParams.get("cash_reservation"))||null;activateView(next,{historyMode:"none",cashReservationId:nextCash,dailyTab:url.searchParams.get("daily_tab"),reservationId:next==="reservations"?Number(url.searchParams.get("reservation"))||null:null})};window.addEventListener("popstate",onPopState);return()=>window.removeEventListener("popstate",onPopState)},[activateView,session.status,featureState.status])
  useEffect(()=>{if(session.status!=="ready"||featureState.status==="loading")return;if(!canOpenView(role,view,featureState.flags,rolePermissions))activateView("dashboard",{historyMode:"replace"})},[session.status,role,featureState.status,featureState.flags,rolePermissions,view,activateView])
  function toggleTheme(){setTheme(current=>{const next=current==="dark"?"light":"dark";persistTheme(next);return next})}
  if(session.status==="loading")return <PmsBootScreen ready={false}/>
  if(session.status!=="ready")return <AccessGate status={session.status} error={session.error}/>
  if(featureState.status==="loading"||featureState.status==="idle")return <PmsBootScreen ready={false}/>
  if(featureState.status!=="ready")return <AccessGate status="error" error="No se pudieron verificar los permisos de la propiedad."/>
  if(!bootChecked||!bootDone)return <PmsBootScreen ready={bootChecked} property={session.property} onComplete={bootChecked?completeBoot:undefined}/>
  const shared={propertyId:session.propertyId,property:session.property},isMounted=id=>mountedViews.has(id),pane=(id,node)=>allowedSet.has(id)?<WorkspacePane key={session.propertyId+":"+id+":"+(discardVersions[id]||0)} id={id} active={view===id} mounted={isMounted(id)&&(!["website","directbooking","integrationpayments"].includes(id)||view===id)}><LinkedWorkspace view={id} allowedViews={allowedViews} onNavigate={activateView}>{node}</LinkedWorkspace></WorkspacePane>:null
  return <div className={`${s.app} ${visual.system}`} data-theme={theme}><style>{`[data-workspace] > section > header p{display:none!important}
[data-workspace] [data-compact-controls]{display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:flex-end!important;flex-wrap:wrap!important;gap:8px!important;min-height:0!important;margin:0!important;padding:0!important;background:transparent!important;border:0!important;box-shadow:none!important}
[data-workspace] [data-compact-controls]>div{min-width:0;max-width:100%}
[data-workspace] [data-compact-controls] button{max-width:100%}`}</style><PmsSidebar platformAdmin={platformAdmin} view={view} onView={activateView} property={session.property} properties={session.properties} onProperty={id=>{if(id!==session.propertyId&&confirmLeave(undefined,()=>{}))session.selectProperty(id)}} user={session.user} featureFlags={featureState.flags} rolePermissions={rolePermissions} buildId={buildId} badges={{messages:messageUnread}}/><main className={`${s.workspace} ${glass.mobileSafeArea}`} data-planning-layout={view==="planning"?"true":undefined}><PmsTopbar onOpenOlivia={allowedSet.has("reservations")?()=>window.dispatchEvent(new CustomEvent("hl:starter-ai",{detail:{propertyId:session.propertyId,mode:"ask"}})):null} title={NAV_LABELS[view]||"Dashboard"} info={VIEW_DESCRIPTIONS[view]||""} theme={theme} onToggleTheme={toggleTheme} onNewReservation={allowedSet.has("planning")?startNewReservation:null} onNewQuote={allowedSet.has("quotes")?()=>activateView("quotes"):null} onOpenSearch={()=>setSearchOpen(true)} onOpenActivity={allowedSet.has("audit")?()=>activateView("audit"):null} onOpenNotifications={()=>setNotificationsOpen(true)} notificationCount={notificationCount} supportUnread={supportAlerts.count} onOpenSupport={allowedSet.has("support")?()=>{setSupportFocus(supportAlerts.latest?.thread_id?{id:supportAlerts.latest.thread_id,nonce:Date.now()}:null);activateView("support")}:null} timeZone={featureState.settings?.preferences?.timezone}/><ReservationReturnBar view={view} onReturn={reservationId=>activateView("reservations",{reservationId,restoreScroll:false})}/>{pane("dashboard",<>{view==="dashboard"&&allowedSet.has("onboarding")&&["owner","manager","admin"].includes(role)&&<DashboardSetupEntry key={session.propertyId+":"+session.user?.id} {...shared} userId={session.user?.id} onNavigate={activateView}/>}<DashboardWorkspace key={session.propertyId} {...shared} active={view==="dashboard"} onNavigate={activateView} allowedViews={allowedViews}/></>)}{pane("portfolio",<PortfolioWorkspace properties={session.properties} activePropertyId={session.propertyId} onProperty={id=>{if(id!==session.propertyId&&confirmLeave(undefined,()=>{}))session.selectProperty(id)}} onNavigate={activateView}/>)}{pane("planning",<PlanningWorkspace key={session.propertyId} {...shared} active={view==="planning"} allowedViews={allowedViews} onNavigate={activateView} newReservationRequest={newReservationRequest}/>)}{pane("reservations",<ReservationsWorkspace key={reservationListVersion} {...shared} onNavigate={activateView} allowedViews={allowedViews} focusReservationId={reservationFocus} onFocusHandled={()=>setReservationFocus(null)}/>)}{pane("quotes",<QuotesWorkspace {...shared} onNavigate={activateView}/>)}{pane("guests",<GuestsWorkspace {...shared}/>)}{pane("messages",<MessagesWorkspace {...shared} onNavigate={activateView} allowedViews={allowedViews}/>)}{pane("maintenance",<OperationsWorkspace {...shared} initialTab="maintenance" onNavigate={activateView} allowedViews={allowedViews}/>)}{pane("tasks",<OperationsWorkspace {...shared} initialTab="tasks" onNavigate={activateView} allowedViews={allowedViews}/>)}{featureState.flags.guest_requests&&pane("requests",<OperationsWorkspace {...shared} initialTab="requests" onNavigate={activateView} allowedViews={allowedViews}/>)}{pane("housekeeping",<HousekeepingWorkspace {...shared} onNavigate={activateView} allowedViews={allowedViews} guestRequestsEnabled={featureState.flags.guest_requests===true}/>)}{pane("inventory",<InventoryWorkspace {...shared}/>)}{pane("services",<ServicesWorkspace {...shared}/>)}{pane("dailycash",<DailyCashWorkspace {...shared} onNavigate={activateView} focusReservationId={cashReservationFocus} onFocusHandled={()=>setCashReservationFocus(null)}/>)}{pane("dailycontrol",<DailyControlWorkspace {...shared} focus={dailyFocus} active={view==="dailycontrol"}/>)}{pane("finance",<FinanceWorkspace {...shared}/>)}{pane("receptionreports",<ReceptionReportsWorkspace {...shared}/>)}{pane("rates",<RatesWorkspace {...shared}/>)}{pane("onboarding",<OnboardingWorkspace key={session.propertyId} {...shared} active={view==="onboarding"} onNavigate={activateView}/>)}{pane("directbooking",<DirectBookingPanel key={session.propertyId} {...shared}/>)}{pane("website",<WebsitePanel {...shared}/>)}{pane("growth",<GrowthWorkspace {...shared}/>)}{pane("revenue",<RevenueWorkspace {...shared} onNavigate={activateView}/>)}{pane("intelligence",<IntelligenceWorkspace {...shared}/>)}{pane("channelmanager",<ChannelManagerWorkspace {...shared}/>)}{pane("reports",<ReportsWorkspace {...shared}/>)}{pane("audit",<AuditWorkspace {...shared}/>)}{pane("staff",<StaffWorkspace {...shared}/>)}{pane("integrations",<IntegrationsWorkspace {...shared} section="apps" onNavigate={activateView}/>)}{pane("integrationapi",<IntegrationsWorkspace {...shared} section="api" onNavigate={activateView}/>)}{pane("integrationmessages",<IntegrationsWorkspace {...shared} section="messages" onNavigate={activateView}/>)}{pane("integrationpayments",<section style={{padding:"20px 22px"}}><OnlinePaymentsPanel propertyId={session.propertyId}/></section>)}{pane("subscription",<SubscriptionWorkspace {...shared} onNavigate={activateView} allowedViews={allowedViews}/>)}{pane("settings",<SettingsWorkspace key={session.propertyId} {...shared}/>)}{pane("help",<HelpWorkspace onNavigate={activateView} allowedViews={allowedViews}/>)}{pane("support",<SupportWorkspace key={session.propertyId} {...shared} onNavigate={activateView} allowedViews={allowedViews} active={view==="support"} focusThread={supportFocus} supportAlerts={supportAlerts}/>)}</main><PmsMobileNav platformAdmin={platformAdmin} view={view} onView={activateView} allowedViews={allowedViews}/><PmsGlobalSearch open={searchOpen} onClose={()=>setSearchOpen(false)} propertyId={session.propertyId} onNavigate={activateView} allowedViews={allowedViews}/><PmsNotificationCenter allowedViews={allowedViews} open={notificationsOpen} onOpen={()=>setNotificationsOpen(true)} onClose={()=>setNotificationsOpen(false)} propertyId={session.propertyId} onNavigate={activateView} onCountChange={setNotificationCount} timeZone={featureState.settings?.preferences?.timezone}/><PaymentAlertWatcher allowedViews={allowedViews} propertyId={session.propertyId} onNavigate={activateView} onUnreadChange={setMessageUnread}/>{allowedSet.has("reservations")&&<StarterAssistantHost key={session.propertyId} propertyId={session.propertyId} propertyName={session.property?.name} canReports={allowedSet.has("reports")}/>}{allowedSet.has("support")&&<HotelSupportDock key={session.propertyId+":"+session.user?.id} propertyId={session.propertyId} alerts={supportAlerts} active={view==="dashboard"&&!searchOpen&&!notificationsOpen} onExpand={id=>{setSupportFocus(id?{id,nonce:Date.now()}:null);activateView("support")}}/>}{platformAdmin&&<PrivateAdminTools key={session.user.id} userId={session.user.id} propertyId={session.propertyId} properties={session.properties} hotel/>}<PmsToastHost/><PmsUpdateNotice buildId={buildId}/></div>
}