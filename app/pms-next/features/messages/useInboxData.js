"use client"

import{useCallback,useEffect,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"

const CONVERSATION_SELECT="id,connection_id,channel,external_thread_id,external_contact_id,contact_name,contact_email,contact_phone,last_message_at,last_message_text,unread_count,status,guest_profile_id,reservation_id,room_id,context_link_source,context_linked_at,created_at,updated_at"

export default function useInboxData(propertyId,active,selectedId){
  const[conversations,setConversations]=useState([])
  const[history,setHistory]=useState(null)
  const[limit,setLimit]=useState(60)
  const revision=useRef(0),[refresh,setRefresh]=useState(0)
  const current=conversations.find(item=>item.id===selectedId)
  const lastAt=current?.last_message_at,unread=current?.unread_count
  const messages=history?.id===selectedId?history.rows:[]
  const ready=history?.id===selectedId&&history.at===lastAt&&history.count===unread
  useEffect(()=>{setLimit(60)},[selectedId])
  useEffect(()=>{
    if(!active||!current?.id)return
    let cancelled=false
    async function fetchHistory(){
      const data=[]
      while(data.length<=limit){
        const size=Math.min(100,limit+1-data.length)
        const {data:page,error}=await supabase.from("inbox_messages").select("id,conversation_id,external_message_id,direction,sender_external_id,text,payload,occurred_at,created_at")
        .eq("conversation_id",selectedId).order("occurred_at",{ascending:false,nullsFirst:false}).order("id",{ascending:false}).range(data.length,data.length+size-1)
      if(cancelled)return
      if(error){setError("No se pudo cargar el historial. Actualizá la conversación.");return}
        data.push(...page)
        if(page.length<size)break
      }
      setHistory({id:selectedId,at:lastAt,count:unread,rows:data.slice(0,limit).reverse(),more:data.length>limit})
    }
    fetchHistory()
    return()=>{cancelled=true}
  },[active,current?.id,selectedId,lastAt,unread,limit,refresh])
  const[contexts,setContexts]=useState({})
  const[contextLoading,setContextLoading]=useState({})
  const[loading,setLoading]=useState(true)
  const[error,setError]=useState("")

  const load=useCallback(async(options={})=>{
    const silent=Boolean(options?.silent)
    if(!propertyId||!active||document.hidden)return
    const ticket=++revision.current
    if(!silent)setLoading(true)
    if(!silent)setError("")
    try{
      const{data:convs,error:convError}=await supabase.from("inbox_conversations").select(CONVERSATION_SELECT).eq("property_id",propertyId).order("last_message_at",{ascending:false,nullsFirst:false})
      if(convError)throw convError
      if(ticket!==revision.current)return
      setConversations(convs||[])
      if(!silent)setRefresh(value=>value+1)
    }catch(err){if(!silent)setError(err?.message||"No se pudo cargar la bandeja de mensajes.")}
    finally{if(ticket===revision.current||!silent)setLoading(false)}
  },[propertyId,active])

  useEffect(()=>{
    if(!active)return
    load()
    if(!propertyId||typeof window==="undefined")return
    const timer=window.setInterval(()=>load({silent:true}),5000)
    const refresh=()=>load({silent:true})
    const visibility=()=>{if(!document.hidden)refresh()}
    window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",visibility)
    return()=>{revision.current++;window.clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",visibility)}
  },[load,propertyId,active])


  const loadContext=useCallback(async id=>{
    if(!propertyId||!id)return null
    setContextLoading(current=>({...current,[id]:true}))
    try{const{data,error:contextError}=await supabase.rpc("hl_get_inbox_operational_context_v2",{p_property_id:propertyId,p_conversation_id:id});if(contextError)throw contextError;setContexts(current=>({...current,[id]:data||null}));return data||null}
    catch(err){setError(err?.message||"No se pudo resolver el contexto operativo de esta conversación.");return null}
    finally{setContextLoading(current=>({...current,[id]:false}))}
  },[propertyId])

  const setConversationStatus=useCallback(async(id,status)=>{const{data,error:updateError}=await supabase.from("inbox_conversations").update({status,updated_at:new Date().toISOString()}).eq("id",id).eq("property_id",propertyId).select(CONVERSATION_SELECT).single();if(updateError)throw updateError;revision.current++;setConversations(list=>list.map(item=>item.id===data.id?data:item));return data},[propertyId])

  const markRead=useCallback(async (id,at,count)=>{const{data,error:updateError}=await supabase.from("inbox_conversations").update({unread_count:0,updated_at:new Date().toISOString()}).eq("id",id).eq("property_id",propertyId).eq("last_message_at",at).eq("unread_count",count).select(CONVERSATION_SELECT).maybeSingle();if(updateError)throw updateError;if(data){revision.current++;setConversations(list=>list.map(item=>item.id===data.id?data:item))}return data},[propertyId])

  return{conversations,messages,ready,more:history?.id===selectedId&&history.more,older:()=>setLimit(n=>n+60),contexts,contextLoading,loading,error,setError,load,loadContext,setConversationStatus,markRead}
}
