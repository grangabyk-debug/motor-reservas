// Shared, original synthesized notification tones. No external audio service.
export const SOUND_CHOICES=[["reception","Campanita de recepción"],["chime","Carillón suave"],["classic","Aviso clásico"],["digital","Alerta digital"]]
export const REMINDER_CHOICES=[2,3,5,10]
export const normalizeSound=value=>({enabled:value?.enabled!==false,tone:SOUND_CHOICES.some(([id])=>id===value?.tone)?value.tone:"reception",minutes:REMINDER_CHOICES.includes(Number(value?.minutes))?Number(value.minutes):3})
const preferences=new Map()
let context=null,lastSound=0,playing=false
export function setSoundPreference(propertyId,value){if(propertyId)preferences.set(String(propertyId),normalizeSound(value))}
export function getSoundPreference(propertyId){return preferences.get(String(propertyId))||normalizeSound()}
function audio(){if(typeof window==="undefined")return null;const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return null;if(!context||context.state==="closed")context=new Ctx();return context}
export async function unlockSound(){try{const ctx=audio();if(!ctx)return false;if(ctx.state==="suspended")await ctx.resume();return ctx.state==="running"}catch{return false}}
function note(ctx,start,freq,amplitude,decay,type="sine"){const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type=type;osc.frequency.value=freq;gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(amplitude,start+.012);gain.gain.exponentialRampToValueAtTime(.0001,start+decay);osc.connect(gain);gain.connect(ctx.destination);osc.start(start);osc.stop(start+decay+.025)}
export async function playNotificationSound(propertyId,{preview=false,kind="info",tone}={}){
  const pref=getSoundPreference(propertyId)
  if(!preview&&(!pref.enabled||playing||Date.now()-lastSound<1200))return false
  if(!preview)playing=true
  try{const ctx=audio();if(!ctx||(preview?!await unlockSound():ctx.state!=="running"))return false;const now=ctx.currentTime+.025,toneId=tone||pref.tone,level=kind==="urgent"?1:.72
    if(toneId==="reception"){for(const delay of [0,.27])for(const [freq,amp,decay] of [[980,.072,.72],[1730,.035,.38],[2510,.018,.22],[3210,.008,.14]])note(ctx,now+delay,freq,amp*level,decay)}
    else if(toneId==="chime"){[659,880,1047].forEach((freq,i)=>note(ctx,now+i*.13,freq,.105*level,.45))}
    else if(toneId==="classic"){note(ctx,now,740,.11*level,.23);note(ctx,now+.24,988,.10*level,.32)}
    else{note(ctx,now,850,.07*level,.16,"triangle");note(ctx,now+.19,1100,.07*level,.24,"triangle")}
    if(!preview)lastSound=Date.now();return true
  }catch{return false}finally{if(!preview)playing=false}
}
