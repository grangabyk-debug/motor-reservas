"use client"
import {useState,useId} from "react"
import {commercialPriceFromNet,netPriceFromCommercial,normalizeTaxSettings,taxBreakdownFromNet} from "../../core/priceTax"
import s from "./propertyRooms.module.css"
export default function RoomPriceField({net,taxes,currency="ARS",onChange,disabled=false,required=false,note=""}){
 const [enterNet,setEnterNet]=useState(false),id=useId(),config=normalizeTaxSettings(taxes),hasVat=config.enabled&&config.vat_rate>0,mode=hasVat&&enterNet?"tax_excluded":"tax_included",entryConfig={...config,price_tax_mode:mode};
 const breakdown=taxBreakdownFromNet(net,config),amount=net===""?"":commercialPriceFromNet(net,entryConfig),money=value=>new Intl.NumberFormat("es-AR",{style:"currency",currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(value);
 return <div className={s.priceField}><label htmlFor={id}>{hasVat?(enterNet?"Tarifa base sin IVA":"Tarifa final por noche (IVA incluido)"):"Tarifa final por noche"} · {currency}{required?" *":""}<input id={id} type="number" min={required?"0.01":"0"} step="0.01" required={required} disabled={disabled} value={amount} onChange={event=>onChange(event.target.value===""?"":netPriceFromCommercial(event.target.value,entryConfig))}/></label>{hasVat&&<label className={s.priceMode}><input type="checkbox" checked={enterNet} disabled={disabled} onChange={event=>setEnterNet(event.target.checked)}/>Ingresar importe sin IVA</label>}<div className={s.priceBreakdown}>{hasVat&&<><div><span>Neto</span><b>{money(breakdown.net)}</b></div><div><span>IVA {config.vat_rate}%</span><b>{money(breakdown.tax)}</b></div></>}<div><strong>Precio final</strong><b>{money(breakdown.final)}</b></div></div>{note&&<small>{note}</small>}</div>
}
