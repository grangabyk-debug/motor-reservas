"use client"
import{useCallback,useEffect,useMemo,useRef,useState}from"react"
import{supabase}from"../../../../lib/supabase"
const none={view:false,assign:false,remove:false,manage:false}
async function pages(makeQuery){
 const result=[]
 for(let from=0;;from+=200){const{data,error}=await makeQuery().range(from,from+199);if(error)throw error;const rows=data||[];result.push(...rows);if(rows.length<200)return result}
}
export default function useReservationTags(propertyId,enabled=true){
 const [state,setState]=useState({scope:null,catalog:[],links:[],permissions:none,loading:true,error:""}),run=useRef(0)
 const load=useCallback(async()=>{
  const n=++run.current
  if(!enabled||!propertyId){setState({scope:propertyId,catalog:[],links:[],permissions:none,loading:false,error:""});return}
  setState(old=>old.scope===propertyId?{...old,loading:true,error:""}:{scope:propertyId,catalog:[],links:[],permissions:none,loading:true,error:""})
  try{
   const {data:permissions,error}=await supabase.rpc("hl_reservation_tag_permissions",{p_property_id:propertyId});if(error)throw error
   const [catalog,links]=permissions?.view?await Promise.all([
    pages(()=>supabase.from("hotel_reservation_tag_catalog").select("id,label,color,description,active,category,icon").eq("property_id",propertyId).order("id")),
    pages(()=>supabase.from("hotel_reservation_tag_links").select("reservation_id,tag_id").eq("property_id",propertyId).order("reservation_id").order("tag_id"))
   ]):[[],[]]
   if(run.current===n)setState({scope:propertyId,catalog,links,permissions:permissions||none,loading:false,error:""})
  }catch(e){if(run.current===n)setState({scope:propertyId,catalog:[],links:[],permissions:none,loading:false,error:e?.message||"No se pudieron cargar las etiquetas."});throw e}
 },[enabled,propertyId])
 useEffect(()=>{load().catch(()=>{});return()=>{run.current++}},[load])
 const scoped=useMemo(()=>state.scope===propertyId&&enabled?state:{scope:propertyId,catalog:[],links:[],permissions:none,loading:enabled,error:""},[state,propertyId,enabled])
 const byReservation=useMemo(()=>{
  const tags=new Map(scoped.catalog.map(t=>[t.id,t])),map=new Map()
  for(const link of scoped.links){const tag=tags.get(link.tag_id);if(!tag)continue;const id=String(link.reservation_id);if(!map.has(id))map.set(id,[]);map.get(id).push(tag)}
  return map
 },[scoped.catalog,scoped.links])
 async function assign(ids,tags){
  const{data,error}=await supabase.rpc("hl_assign_reservation_tags",{p_property_id:propertyId,p_reservation_ids:ids,p_tag_ids:tags});if(error)throw error;try{await load()}catch{}return data||[]
 }
 async function save(tag){
  const patch={label:tag.label.trim(),color:tag.color,description:tag.description.trim(),category:String(tag.category||"").trim(),icon:tag.icon||""}
  const q=tag.id?supabase.from("hotel_reservation_tag_catalog").update(patch).eq("property_id",propertyId).eq("id",tag.id):supabase.from("hotel_reservation_tag_catalog").insert({...patch,property_id:propertyId})
  const{data,error}=await q.select("id").single();if(error)throw error;await load();return data
 }
 async function archive(tag){const{error}=await supabase.from("hotel_reservation_tag_catalog").update({active:!tag.active}).eq("property_id",propertyId).eq("id",tag.id).select("id").single();if(error)throw error;await load()}
 async function remove(id,tagId){const{error}=await supabase.from("hotel_reservation_tag_links").delete().eq("property_id",propertyId).eq("reservation_id",id).eq("tag_id",tagId).select("tag_id").single();if(error)throw error;await load()}
 return{...scoped,byReservation,load,assign,save,archive,remove}
}
