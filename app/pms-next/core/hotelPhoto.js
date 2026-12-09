"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../lib/supabase"
const BUCKET="hotel-media"
const types={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}
export const isHotelPhotoPath=(id,path)=>Boolean(id&&typeof path==="string"&&path.startsWith(id+"/branding/")&&path.split("/").length===3)
export async function signHotelPhoto(id,path){
 if(!isHotelPhotoPath(id,path))throw Error("Ruta de imagen inválida.")
 const{data,error}=await supabase.storage.from(BUCKET).createSignedUrl(path,3600)
 if(error||!data?.signedUrl)throw error||Error("No se pudo abrir la foto.")
 return data.signedUrl
}
export async function uploadHotelPhotoFile(id,file){
 if(!types[file.type])throw Error("La foto debe ser JPG, PNG o WebP.")
 if(!file.size||file.size>8*1024*1024)throw Error("Elegí una foto de hasta 8 MB.")
 const path=id+"/branding/hotel-"+crypto.randomUUID()+"."+types[file.type]
 const{error}=await supabase.storage.from(BUCKET).upload(path,file,{cacheControl:"300",upsert:false,contentType:file.type})
 if(error)throw error
 try{await signHotelPhoto(id,path)}catch(err){await deleteHotelPhoto(id,path).catch(()=>{});throw err}
 return path
}
export async function deleteHotelPhoto(id,path){
 if(!isHotelPhotoPath(id,path))return
 const{error}=await supabase.storage.from(BUCKET).remove([path])
 if(error)throw error
}
export function useHotelPhotoUrl(id,path){
 const[state,setState]=useState({path:null,url:"",error:""})
 useEffect(()=>{let alive=true;setState({path,url:"",error:""});if(!isHotelPhotoPath(id,path))return
 const refresh=()=>signHotelPhoto(id,path).then(url=>{if(alive)setState({path,url,error:""})}).catch(()=>{if(alive)setState({path,url:"",error:"No se pudo visualizar la foto."})})
 refresh();const timer=setInterval(refresh,50*60*1000)
 window.addEventListener("focus",refresh)
 return()=>{alive=false;clearInterval(timer);window.removeEventListener("focus",refresh)}
 },[id,path])
 return state.path===path&&isHotelPhotoPath(id,path)?state:{url:"",error:""}
}
