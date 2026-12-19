"use client"

import {useEffect,useState} from "react"
import {supabase} from "../../../../lib/supabase"
import {moduleAllowed} from "../../core/releaseProfile.mjs"

const columns={
  reservas:"id,fecha_entrada,fecha_salida,estado,no_show,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,tipo_estadia,tarifa_noche,descuento_importe,moneda,canal_reserva,created_at,group_id,partner_id,tentative_expired_at,tentative_expires_at",
  habitaciones:"id,tipo,activa,estado",
  bloqueos:"id,habitacion_id,fecha_desde,fecha_hasta",
  hotel_channel_costs:"id,channel_name,currency,commission_percent,fixed_fee_per_reservation,active"
}
async function pages(table,pid,range,signal){
  const acc=[]
  for(let i=0;;i+=500){
    if(signal.aborted)return []
    let query=supabase.from(table).select(columns[table]).eq("property_id",pid)
    if(table==="reservas")query=query.is("merged_into_id",null).lte("fecha_entrada",range.to).gt("fecha_salida",range.from)
    if(table==="bloqueos")query=query.lte("fecha_desde",range.to).gt("fecha_hasta",range.from)
    const result=await query.order("id").range(i,i+499).abortSignal(signal)
    if(result.error)throw Error("No se pudo consultar el período. Volvé a intentarlo.")
    const rows=result.data||[]
    acc.push(...rows)
    if(acc.length>30000)throw Error("Hay más de 30.000 registros. Seleccioná un período más corto.")
    if(rows.length<500)return acc
  }
}
async function load(pid,range,prior,signal){
  const auth=await supabase.rpc("hl_property_subscription_snapshot",{p_property_id:pid}).abortSignal(signal)
  if(auth.error||!moduleAllowed(auth.data,"core_pms")||!moduleAllowed(auth.data,"intelligence"))
    throw Error("No pudimos verificar el acceso a Inteligencia avanzada para este hotel.")
  const read=async table=>{
    const rows=await pages(table,pid,range,signal)
    if(!prior)return rows
    const before=await pages(table,pid,prior,signal)
    return [...new Map([...before,...rows].map(r=>[r.id,r])).values()]
  }
  const [rooms,channelCosts,reservations,blocks]=await Promise.all([
    pages("habitaciones",pid,null,signal),pages("hotel_channel_costs",pid,null,signal),read("reservas"),read("bloqueos")
  ])
  return {rooms,channelCosts,reservations,blocks}
}
export default function useDetailedAnalysis(propertyId,range,prior){
  const [view,set]=useState({}),[revision,reload]=useState(0)
  const key=[propertyId,range.from,range.to,prior?.from,prior?.to,revision].join(":")
  useEffect(()=>{
    if(!propertyId)return
    const ctrl=new AbortController()
    load(propertyId,range,prior,ctrl.signal).then(data=>{
      if(!ctrl.signal.aborted)set({key,data})
    }).catch(e=>{if(!ctrl.signal.aborted)set({key,error:e.message||"No se pudo consultar Inteligencia."})})
    return ()=>ctrl.abort()
  },[key])
  return {...(key===view.key?view:{}),refresh:()=>reload(i=>i+1)}
}
