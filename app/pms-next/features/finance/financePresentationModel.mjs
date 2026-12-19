export const financialReservationStatus=row=>row.no_show||row.estado==="no_show"?"No se presentó":row.estado
const number=v=>Number.isFinite(Number(v))?Number(v):0
const code=v=>String(v||"ARS").trim().toUpperCase()||"ARS"
export function financialTotals(reservations,payments){
 const out=new Map(),get=c=>{const key=code(c);if(!out.has(key))out.set(key,{currency:key,booked:0,collected:0});return out.get(key)}
 for(const r of reservations){if(r.no_show||["cancelada","fusionada","no_show","borrador","presupuesto"].includes(r.estado))continue;get(r.moneda).booked+=number(r.precio_total)}
 for(const p of payments){if(p.estado!=="confirmado")continue;get(p.moneda).collected+=Math.max(0,number(p.monto)-number(p.refunded_amount))}
 return [...out.values()].sort((a,b)=>a.currency.localeCompare(b.currency))
}
export function filterCashMovements(rows,{currency="all",direction="all",method="all",query=""}={},reservations=new Map(),group=x=>x){
 const q=String(query).trim().toLowerCase()
 return rows.filter(r=>{const reservation=reservations.get(Number(r.reservation_id));return(currency==="all"||r.currency===currency)&&(direction==="all"||r.direction===direction)&&(method==="all"||group(r.method)===method)&&(!q||[r.concept,r.reference,r.method,reservation?.numero_reserva,reservation?.nombre_huesped,reservation?.habitacion_nombre].some(x=>String(x||"").toLowerCase().includes(q)))})
}
export function cashMovementTotals(rows){
 const out=new Map()
 for(const row of rows){const c=code(row.currency),s=out.get(c)||{currency:c,income:0,expense:0};s[row.direction==="out"?"expense":"income"]+=number(row.amount);out.set(c,s)}
 return [...out.values()].sort((a,b)=>a.currency.localeCompare(b.currency))
}

// Presentation only. No changes to accounting or settlement amounts.
export function groupCashRows(rows,key,reservations=new Map(),profiles=new Map(),methodLabel=x=>x){if(!key||key==="none")return[{label:"",rows}];const groups=new Map();for(const r of rows){const reservation=reservations.get(Number(r.reservation_id));const label=key==="currency"?r.currency:key==="method"?methodLabel(r.method):key==="user"?profiles.get(r.created_by)?.full_name||"Usuario sin identificar":key==="reservation"?reservation?.numero_reserva||"Sin reserva":"Sin grupo";if(!groups.has(label))groups.set(label,[]);groups.get(label).push(r)}return [...groups].sort(([a],[b])=>String(a).localeCompare(String(b),"es")).map(([label,rows])=>({label,rows}))}
export function sortCashRows(rows,key="date",ascending=false,reservations=new Map()){const val=r=>key==="amount"?number(r.amount):key==="reservation"?reservations.get(Number(r.reservation_id))?.numero_reserva||"":key==="concept"?r.concept||"":r.created_at||"";return [...rows].sort((a,b)=>(ascending?1:-1)*(key==="amount"?val(a)-val(b):String(val(a)).localeCompare(String(val(b)),"es",{numeric:true})))}

export function cashSessionDifference(row){if([row.closing_amount,row.closing_amount_usd,row.expected_amount,row.expected_amount_usd].some(v=>v==null||!Number.isFinite(Number(v))))return null;return{ARS:Math.round((Number(row.closing_amount)-Number(row.expected_amount))*100)/100,USD:Math.round((Number(row.closing_amount_usd)-Number(row.expected_amount_usd))*100)/100}}
export function filterCashSessions(rows,{user="all",difference="all",query="",drawer="all",defaultDrawerId=null}={}){const q=String(query).trim().toLowerCase();return rows.filter(row=>{const diff=cashSessionDifference(row);return(drawer==="all"||String(row.drawer_id||defaultDrawerId)===drawer)&&(user==="all"||String(row.opened_by)===user)&&(!q||String(row.id).toLowerCase().includes(q))&&(difference==="all"||diff&&(difference==="balanced"?diff.ARS===0&&diff.USD===0:difference==="surplus"?diff.ARS>0||diff.USD>0:difference==="shortage"?diff.ARS<0||diff.USD<0:false))})}

// Fail closed: never infer the latest shift when more than one is open.
export function resolveOpenCashSession(rows,propertyId,sessionId=null){if(rows.some(r=>String(r.property_id)!==String(propertyId)))throw Error("La caja no pertenece a la propiedad.");const open=rows.filter(r=>r.status==="open");if(sessionId!=null){const selected=open.find(r=>String(r.id)===String(sessionId));if(!selected)throw Error("La caja seleccionada ya no está abierta.");return selected}if(open.length>1)throw Error("Hay varias cajas abiertas. No se puede elegir un turno automáticamente.");return open[0]||null}

// Physical ledger: gross receipt and actual withdrawal/reversal are separate entries, never net a refund twice.
export function physicalDrawerRows(session,rows){return rows.filter(r=>String(r.session_id)===String(session.id)&&(/efect/.test(String(r.method||"").trim().toLowerCase())||String(r.method||"").trim().toLowerCase()==="cash"))}
export function physicalDrawerTotals(session,rows){const income={ARS:0,USD:0},expense={ARS:0,USD:0};for(const r of physicalDrawerRows(session,rows)){const c=code(r.currency);if(c!=="ARS"&&c!=="USD")throw Error("Moneda de caja no admitida");const amount=number(r.amount);if(amount<=0)throw Error("Importe de caja inválido");const target=["expense","refund"].includes(String(r.movement_type||"").trim().toLowerCase())?expense:income;target[c]+=amount}const round=v=>Math.round(v*100)/100;for(const c of ["ARS","USD"]){income[c]=round(income[c]);expense[c]=round(expense[c])}return{income,expense,expected:{ARS:round(number(session.opening_amount)+income.ARS-expense.ARS),USD:round(number(session.opening_amount_usd)+income.USD-expense.USD)}}}

// Drawer selection never silently changes an explicitly selected till to a different one.
export function selectCashDrawer(drawers,sessions,requestedId){const active=drawers.filter(d=>d.active),defaultId=active.find(d=>d.is_default)?.id;const selected=requestedId?active.find(d=>d.id===requestedId):active.find(d=>sessions.length===1&&(sessions[0].drawer_id===d.id||(!sessions[0].drawer_id&&d.is_default)))||active.find(d=>d.id===defaultId)||active[0];if(!selected)return{drawer:null,session:null};const matches=sessions.filter(s=>s.status==="open"&&(s.drawer_id===selected.id||(!s.drawer_id&&selected.is_default)));if(matches.length>1)throw Error("Hay más de un turno abierto en esta caja.");return{drawer:selected,session:matches[0]||null}}
