"use client"
import{useCallback,useEffect,useState}from"react"
import{normalizeRoomViewOrder}from"./roomOrder"
export default function useRoomViewOrder(propertyId){
 const key=propertyId?"hl:pms:room-view-order:"+propertyId:"", [state,setState]=useState({key:"",value:"category"})
 useEffect(()=>{if(!key)return;const read=()=>{let value="category";try{value=normalizeRoomViewOrder(localStorage.getItem(key))}catch{}setState({key,value})};read();const sync=e=>{if(e.detail?.key===key)setState({key,value:normalizeRoomViewOrder(e.detail.value)})},storage=e=>{if(e.key===key)read()};window.addEventListener("hl:room-view-order",sync);window.addEventListener("storage",storage);return()=>{window.removeEventListener("hl:room-view-order",sync);window.removeEventListener("storage",storage)}},[key])
 const change=useCallback(value=>{if(!key)return;value=normalizeRoomViewOrder(value);setState({key,value});try{localStorage.setItem(key,value)}catch{}window.dispatchEvent(new CustomEvent("hl:room-view-order",{detail:{key,value}}))},[key])
 return [state.key===key?state.value:"category",change]
}
