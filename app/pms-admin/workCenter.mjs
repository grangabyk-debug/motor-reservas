export const dayAR=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())
export const priorityLabel={low:"Baja",normal:"Normal",high:"Alta",urgent:"Urgente"}
export const taskText=m=>(m?.body?.trim()||"Revisar imagen del chat interno").slice(0,3000)
export function pendingReminders(tasks,person,now=Date.now()){return (tasks||[]).filter(t=>t.status==="open"&&t.reminder_at&&Date.parse(t.reminder_at)<=now&&(t.reminder_scope!=="personal"||t.responsible===person))}
export function hotelPriorities(rows){return [...(rows||[])].sort((a,b)=>score(b)-score(a)||String(a.name).localeCompare(String(b.name)))}
const score=h=>Number(h.tasks_overdue||0)*4+Number(h.support_pending||0)*3+Number(h.maintenance||0)*2
export function occupancy(h){return h.rooms>0?Math.min(100,Math.round(100*h.occupied/h.rooms)):0}
export function safeSearch(q){return String(q||"").trim().slice(0,150).replace(/[%_\\]/g," ")}
export function chatTone(choice){if(choice==="none")return;try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;const context=new Audio();context.resume().then(()=>{const notes=choice==="bell"?[880,1175]:[660,880];notes.forEach((freq,i)=>{const osc=context.createOscillator(),g=context.createGain(),t=context.currentTime+i*.14;osc.type="sine";osc.frequency.value=freq;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.09,t+.025);g.gain.exponentialRampToValueAtTime(.0001,t+.23);osc.connect(g);g.connect(context.destination);osc.start(t);osc.stop(t+.24)});setTimeout(()=>context.close().catch(()=>{}),650)}).catch(()=>context.close().catch(()=>{}))}catch{}}
