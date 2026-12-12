export const IMPULSE_SERVICES=Object.freeze([
 {id:"diagnostico",name:"Diagnóstico inicial",description:"Una primera conversación para entender tu hotel y detectar prioridades."},
 {id:"asesoria",name:"Asesoría comercial",description:"Plan de acción para ventas, seguimiento de consultas y ocupación."},
 {id:"gerenciamiento",name:"Gerenciamiento remoto",description:"Acompañamiento continuo, coordinación con responsables y reuniones de equipo."}
].map(Object.freeze))
export const impulseService=id=>IMPULSE_SERVICES.find(s=>s.id===id)||null
export const impulseHref=(id,meeting=false)=>"/registro?interes=gestion&servicio="+encodeURIComponent(impulseService(id)?.id||"diagnostico")+(meeting?"&asesoria=1":"")
export function occupancyScenario(rooms,occupancy,rate,growth){const r=Number(rooms),o=Number(occupancy),a=Number(rate),g=Number(growth);if(![r,o,a,g].every(Number.isFinite)||r<1||r>1000||o<0||o>100||a<0||a>100000000||g<0||g>100)return null;const target=Math.min(100,o+g),nights=r*30*(target-o)/100;return {target,nights,revenue:nights*a}}
