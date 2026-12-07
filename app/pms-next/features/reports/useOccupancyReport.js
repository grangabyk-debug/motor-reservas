"use client"

import{useCallback,useEffect,useMemo,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{calculateOccupancy}from"./occupancyMetrics.mjs"
import{fetchReportRows}from"./reportData.mjs"

const money=(value,currency)=>{try{return new Intl.NumberFormat("es-AR",{style:"currency",currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(value)||0)}catch{return`${currency} ${(Number(value)||0).toFixed(2)}`}}
const pct=value=>`${(Number(value)||0).toLocaleString("es-AR",{minimumFractionDigits:1,maximumFractionDigits:1})} %`

export const OCCUPANCY_COLUMNS=[
  {key:"date",label:"Fecha",required:true},{key:"weekday",label:"Día"},{key:"occupied",numericKey:"occupiedValue",label:"Ocupadas",required:true},{key:"adr",numericKey:"adrValue",label:"ADR",required:true},{key:"revpar",numericKey:"revparValue",label:"RevPAR",required:true},
  {key:"guests",numericKey:"guestsValue",label:"Huéspedes"},{key:"occupancy",numericKey:"occupancyValue",label:"Ocupación"},{key:"available",numericKey:"availableValue",label:"Disponibles"},{key:"subtotal",numericKey:"revenueValue",label:"Subtotal"},{key:"currency",label:"Moneda"},
]

export const OCCUPANCY_TOTALS=[
  {key:"occupied",label:"Habitaciones/noche",value:rows=>rows.reduce((sum,row)=>sum+(Number(row.occupiedValue)||0),0)},
  {key:"guests",label:"Huéspedes/noche",value:rows=>rows.reduce((sum,row)=>sum+(Number(row.guestsValue)||0),0)},
  {key:"revenue",label:"Ingresos alojamiento",value:rows=>rows.length?money(rows.reduce((sum,row)=>sum+(Number(row.revenueValue)||0),0),rows[0].currency):money(0,"ARS")},
]

export function rangeLabel(start,end){
  const format=value=>{const[y,m,d]=String(value||"").split("-");return y&&m&&d?`${d}/${m}/${y}`:value||""}
  return start===end?format(start):`${format(start)} → ${format(end)}`
}

export default function useOccupancyReport({propertyId,startDate,endDate,enabled=true}){
  const[rows,setRows]=useState([]),[reservationTotals,setReservationTotals]=useState({}),[loading,setLoading]=useState(false),[error,setError]=useState(""),[currency,setCurrency]=useState("ARS"),[refresh,setRefresh]=useState(0)
  const reload=useCallback(()=>setRefresh(value=>value+1),[])
  useEffect(()=>{
    let alive=true
    if(!propertyId||!enabled||!startDate||!endDate||startDate>endDate){setRows([]);setReservationTotals({});return}
    ;(async()=>{
      setLoading(true);setError("");setRows([]);setReservationTotals({})
      try{
        const[rooms,reservations,blocks,settingRes]=await Promise.all([
          fetchReportRows(()=>supabase.from("habitaciones").select("id").eq("property_id",propertyId).eq("activa",true)),
          fetchReportRows(()=>supabase.from("reservas").select("id,fecha_entrada,fecha_salida,estado,no_show,cantidad_huespedes,habitacion_id,habitaciones_ids,habitaciones_detalle,room_checkout_dates,moneda,precio_total,subtotal,tarifa_noche").eq("property_id",propertyId).lte("fecha_entrada",endDate).gt("fecha_salida",startDate)),
          fetchReportRows(()=>supabase.from("bloqueos").select("id,habitacion_id,fecha_desde,fecha_hasta").eq("property_id",propertyId).lte("fecha_desde",endDate).gt("fecha_hasta",startDate)),
          supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle(),
        ]);
        if(settingRes.error)throw settingRes.error;
        const items=[],reservationIds=reservations.map(row=>row.id);
        for(let offset=0;offset<reservationIds.length;offset+=100){
          items.push(...await fetchReportRows(()=>supabase.from("hotel_folio_items").select("id,reservation_id,room_id,source_type,source_key,service_date,subtotal,tax,total,currency,status,metadata").eq("property_id",propertyId).eq("status","active").in("reservation_id",reservationIds.slice(offset,offset+100))));
        }
        const settings=settingRes.data?.settings||{},pricing=settings.pricing||{},reportCurrency=String(pricing.rate_currency||settings.preferences?.currency||"ARS").toUpperCase(),fx=Math.max(0,Number(pricing.last_conversion_rate)||0);
        const result=calculateOccupancy({start:startDate,end:endDate,rooms,reservations,blocks,items,currency:reportCurrency,fx});
        const next=result.rows.map(row=>({...row,id:"occ-"+row.day,date:new Intl.DateTimeFormat("es-AR").format(new Date(row.day+"T12:00:00")),weekday:new Intl.DateTimeFormat("es-AR",{weekday:"long"}).format(new Date(row.day+"T12:00:00")),occupied:String(row.occupiedValue),adr:money(row.adrValue,reportCurrency),revpar:money(row.revparValue,reportCurrency),guests:String(row.guestsValue),occupancy:pct(row.occupancyValue),available:String(row.availableValue),subtotal:money(row.revenueValue,reportCurrency),currency:reportCurrency}));
        if(alive){setCurrency(reportCurrency);setRows(next);setReservationTotals(result.reservationTotals)}
      }catch(err){if(alive){setRows([]);setReservationTotals({});setError(err?.message||"No se pudo calcular el informe de ocupación.")}}
      finally{if(alive)setLoading(false)}
    })()
    return()=>{alive=false}
  },[propertyId,startDate,endDate,enabled,refresh])
  return useMemo(()=>({rows,reservationTotals,loading,error,currency,reload}),[rows,reservationTotals,loading,error,currency,reload])
}
