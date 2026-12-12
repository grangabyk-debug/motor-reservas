export const fmtExpiry=(m,y)=>m&&y?`${String(m).padStart(2,"0")}/${String(y).slice(-2)}`:"—"
export const fmtDateTime=value=>value?new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(new Date(value)).replace(".",""):"—"
export const money=(value,currency="ARS")=>new Intl.NumberFormat("es-AR",{style:"currency",currency:currency||"ARS",maximumFractionDigits:2}).format(Number(value)||0)
export const only4=value=>String(value||"").replace(/\D/g,"").slice(-4)
export const OTA_PATTERN=/booking|expedia|despegar|airbnb|agoda|hotelbeds|travelgate|priceline|hotels\.com/i
export const isOtaChannel=value=>OTA_PATTERN.test(String(value||""))
export const isOtaGuarantee=row=>String(row?.provider||"").toLowerCase()==="channel"||isOtaChannel(row?.source_channel)
export const providerLabel=value=>{const v=String(value||"").toLowerCase();if(v.includes("mercado"))return"Mercado Pago";if(v==="channel")return"Channel manager";if(v==="manual")return"Hotel";return value||"Garantía"}
export const statusLabel=value=>({available:"Disponible",pending:"Pendiente",authorized:"Autorizada",captured:"Cobrada",expired:"Vencida",cancelled:"Cancelada"}[String(value||"").toLowerCase()]||value||"Registrada")
export const depositStatusLabel=value=>({held:"Retenido",applied:"Aplicado a cuenta",refunded:"Devuelto",forfeited:"Retenido por el hotel",cancelled:"Cancelado"}[String(value||"").toLowerCase()]||value||"Registrado")
