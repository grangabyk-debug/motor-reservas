"use client"
import{useEffect,useState}from"react"
import{supabase}from"../../../../lib/supabase"
import{convertCurrency,oppositeCurrency,pricingFromSettings}from"../../core/currency"
import{money}from"./folioDisplayUtils.mjs"
import s from"./folioLedger.module.css"
export default function FolioCurrencyPreview({propertyId,currency,charges,paid,transfers,balance}){
 const[target,setTarget]=useState(currency),[quote,setQuote]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState("")
 useEffect(()=>{setTarget(currency);setQuote(null);setError("")},[propertyId,currency])
 useEffect(()=>{if(target===currency||!propertyId)return;let alive=true;setLoading(true);setError("");setQuote(null);(async()=>{try{const res=await supabase.from("property_settings").select("settings").eq("property_id",propertyId).maybeSingle();if(res.error)throw res.error;const pricing=pricingFromSettings(res.data?.settings);let q;if(pricing.fxMode==="manual")q={rate:pricing.manualUsdArs,source:"Configuración manual del hotel",asOf:null};else{const response=await fetch("/api/hotel/exchange-rate",{cache:"no-store"});if(!response.ok)throw Error("Cotización automática no disponible.");q=await response.json()}if(!Number.isFinite(Number(q.rate))||Number(q.rate)<=0)throw Error("No hay un tipo de cambio válido.");if(alive)setQuote(q)}catch(e){if(alive)setError(e.message||"Cotización no disponible.")}finally{if(alive)setLoading(false)}})();return()=>{alive=false}},[target,currency,propertyId])
 if(!propertyId||!["ARS","USD"].includes(currency))return null
 const fmt=value=>money(convertCurrency(value,currency,target,quote?.rate),target)
 return <section className={s.summaryCard}><div className={s.summaryBody}><label>Moneda de consulta <select value={target} onChange={e=>setTarget(e.target.value)}><option value={currency}>{currency} · original</option><option value={oppositeCurrency(currency)}>{oppositeCurrency(currency)} · estimación</option></select></label>{target!==currency&&(loading?<p>Consultando cotización…</p>:error?<p role="status">{error}</p>:quote?<><p>1 USD = {money(quote.rate,"ARS")} · {quote.source||"Cotización"}{quote.asOf?" · "+quote.asOf:""}</p><div><span>Total general</span><b>{fmt(charges)}</b></div><div><span>Pagos asignados</span><b>{fmt(paid-transfers)}</b></div>{transfers>0&&<div><span>Cuenta corriente</span><b>{fmt(transfers)}</b></div>}<div><b>Saldo estimado</b><b>{fmt(balance)}</b></div><p>Conversión informativa al tipo de cambio consultado. No modifica moneda, pagos ni cotizaciones históricas.</p></>:null)}</div></section>
}
