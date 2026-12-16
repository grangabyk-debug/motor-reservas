"use client"
import{folioSummary}from"./folioTransactionModel.mjs"
import{money,fmtDate}from"./folioDisplayUtils.mjs"
import s from"./folioLedger.module.css"
import FolioCurrencyPreview from"./FolioCurrencyPreview"
import FolioDrawerOperation from"./FolioDrawerOperation"
import{useState}from"react"
import{oppositeCurrency}from"../../core/currency"
const depositStatus={held:"En garantía",applied:"Aplicado",refunded:"Devuelto",forfeited:"Retenido",cancelled:"Cancelado"}
export default function FolioSummary({selected,selectedStats,balance,folioItems,folioAllocations=[],payments=[],financeDocuments=[],propertyId,deposits=[],depositError="",reservationId,canManageFinance=false,onRefresh}){
 const[depositOp,setDepositOp]=useState(null)
 const currency=selected.currency||"ARS",summary=folioSummary(folioItems,currency)
 const [choice,setChoice]=useState({folioId:null,currency:null,target:null})
 const target=choice.folioId===selected.id&&choice.currency===currency?choice.target:currency
 const currencies=[...new Set(deposits.map(d=>d.currency).filter(Boolean))]
 const mismatch=folioItems.some(i=>i.status==="active"&&i.currency!==currency)||folioAllocations.some(a=>a.currency!==currency)||Math.abs(summary.total-selectedStats.charges)>.009
 const moneyHere=n=>money(n,currency)
 const transfers=folioAllocations.filter(a=>payments.some(p=>Number(p.id)===Number(a.payment_id)&&p.source==="accounts_receivable")).reduce((sum,a)=>sum+Number(a.amount||0),0)
 const receivables=financeDocuments.filter(d=>d.billing_mode==="account_receivable"&&d.status!=="void"&&d.status!=="draft"&&Number(d.balance)>0)
 const receivableCurrencies=[...new Set(receivables.map(d=>d.currency))]
 return <aside className={s.summary} aria-label="Resumen financiero del folio">
 <details className={s.summaryCard}><summary><b>Depósitos de la reserva</b><strong>{depositError?"No disponible":deposits.length?currencies.map(c=>money(deposits.filter(d=>d.currency===c&&d.status==="held").reduce((a,d)=>a+Number(d.amount||0),0),c)).join(" / "):moneyHere(0)}</strong></summary><div className={s.summaryBody}>{depositError?<p role="status">{depositError}</p>:!deposits.length?<p>Sin depósitos registrados.</p>:deposits.map(d=><div key={d.id}><span>{depositStatus[d.status]||d.status}<small>{fmtDate(d.held_at||d.created_at)} · {d.method||"Sin medio"}</small></span><b>{money(d.amount,d.currency)}</b>{canManageFinance&&d.status==="held"&&!depositOp&&<button type="button" onClick={()=>setDepositOp({mode:"deposit_refund",deposit:d})}>Devolver</button>}</div>)}{canManageFinance&&!depositOp&&<button type="button" onClick={()=>setDepositOp({mode:"receive"})}>Recibir depósito</button>}{depositOp&&<FolioDrawerOperation propertyId={propertyId} reservationId={reservationId} mode={depositOp.mode} deposit={depositOp.deposit} onClose={()=>setDepositOp(null)} onSaved={onRefresh}/>}<p>Las garantías retenidas no son pagos asignados a este folio.</p></div></details>
 {receivables.length>0&&<details className={s.summaryCard}><summary><b>Cuentas por cobrar ({receivables.length})</b><strong>{receivableCurrencies.map(c=>money(receivables.filter(d=>d.currency===c).reduce((sum,d)=>sum+Number(d.balance),0),c)).join(" / ")}</strong></summary><div className={s.summaryBody}>{receivables.map(d=><div key={d.id}><span>{d.billing_to?.name||"Cuenta corriente"}<small>{d.number||"Sin número"} · Vence {fmtDate(d.due_at)}</small></span><b>{money(d.balance,d.currency)}</b></div>)}<p>Deuda pendiente de terceros en toda la reserva; no representa dinero cobrado.</p></div></details>}
 <header><h4>Resumen</h4>{!mismatch&&propertyId&&["ARS","USD"].includes(currency)?<select className={s.currencySelect} aria-label="Moneda de consulta" value={target} onChange={e=>setChoice({folioId:selected.id,currency,target:e.target.value})}><option value={currency}>{currency}</option><option value={oppositeCurrency(currency)}>{oppositeCurrency(currency)} (est.)</option></select>:<span className={s.currency}>{currency}</span>}</header>
 {mismatch?<p role="alert" className={s.error}>El desglose requiere conciliación de importes o moneda.</p>:<>
 <div className={s.summaryCard}><div className={s.summaryLine}><b>Alojamiento</b><strong>{moneyHere(summary.lodging)}</strong></div></div>
 {!!summary.products&&<div className={s.summaryCard}><div className={s.summaryLine}><b>Productos y servicios</b><strong>{moneyHere(summary.products)}</strong></div></div>}
 {!!summary.other&&<div className={s.summaryCard}><div className={s.summaryLine}><b>Otros cargos y ajustes netos</b><strong>{moneyHere(summary.other)}</strong></div></div>}
 <details className={s.summaryCard}><summary><b>Impuestos ({summary.byTax.size})</b><strong>{moneyHere(summary.tax)}</strong></summary><div className={s.summaryBody}>{summary.byTax.size?[...summary.byTax].map(([label,amount])=><div key={label}><span>{label}</span><b>{moneyHere(amount)}</b></div>):<p>Sin impuestos discriminados.</p>}</div></details></>}
 {!mismatch&&<div className={s.summaryCard}><div className={s.summaryLine}><span>Total general</span><b>{moneyHere(selectedStats.charges)}</b></div><div className={s.summaryLine}><span>Pagos asignados</span><b>{moneyHere(selectedStats.paid-transfers)}</b></div>{transfers>0&&<div className={s.summaryLine}><span>Transferencias a cuenta corriente</span><b>{moneyHere(transfers)}</b></div>}{!!selectedStats.invoiced&&<div className={s.summaryLine}><span>Facturado</span><b>{moneyHere(selectedStats.invoiced)}</b></div>}<div className={s.balance}><b>Saldo pendiente</b><strong>{moneyHere(balance)}</strong></div></div>}
 {!mismatch&&<FolioCurrencyPreview propertyId={propertyId} currency={currency} target={target} charges={selectedStats.charges} paid={selectedStats.paid} transfers={transfers} balance={balance}/>}
 <p className={s.caption}>Totales contables del folio completo, no del listado filtrado, en moneda original.</p>
 </aside>
}
