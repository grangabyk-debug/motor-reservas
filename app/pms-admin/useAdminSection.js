"use client"
import{useEffect,useState}from"react"
export const ADMIN_SECTIONS=[{id:"resumen",label:"Resumen general",icon:"grid"},{id:"clientes",label:"Clientes y suscripciones",icon:"users"},{id:"soporte",label:"Soporte y consultas",icon:"message"},{id:"interno",label:"Entornos internos",icon:"hotel"},{id:"modulos",label:"Catálogo de módulos",icon:"layers"},{id:"auditoria",label:"Auditoría interna",icon:"history"}]
export default function useAdminSection(){
 const[section,setSection]=useState("resumen");
 useEffect(()=>{const sync=()=>{const key=window.location.hash.slice(1);setSection(ADMIN_SECTIONS.some(x=>x.id===key)?key:"resumen")};sync();window.addEventListener("hashchange",sync);return()=>window.removeEventListener("hashchange",sync)},[]);
 return section
}
