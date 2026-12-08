"use client"
import{useEffect,useState}from"react"
import{parseAdminHash,ADMIN_SECTIONS}from"./adminNavigation.mjs"
export{ADMIN_SECTIONS}
export function useAdminLocation(){const[hash,setHash]=useState("");useEffect(()=>{const sync=()=>setHash(window.location.hash);sync();window.addEventListener("hashchange",sync);return()=>window.removeEventListener("hashchange",sync)},[]);return {hash,...parseAdminHash(hash)}}
export default function useAdminSection(){return useAdminLocation().section}
