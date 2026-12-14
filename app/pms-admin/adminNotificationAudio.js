"use client"
let context=null
function audio(){if(typeof window==="undefined")return null;const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return null;if(!context||context.state==="closed")context=new Ctx();return context}
export async function unlockAdminAudio(){try{const ctx=audio();if(!ctx)return false;if(ctx.state==="suspended")await ctx.resume();return ctx.state==="running"}catch{return false}}
export function playAdminAudio(pref){try{const ctx=audio();if(!ctx||ctx.state!=="running")return false;if(!pref.volume)return true;const start=ctx.currentTime+.025,level=pref.volume/100;
const notes=pref.tone==="low"?[[330,0,.14],[262,.19,.14],[196,.38,.22]]:[[440,0,.10],[554,.12,.12],[370,.32,.26]];
for(const [freq,delay,duration] of notes){const osc=ctx.createOscillator(),gain=ctx.createGain(),t=start+delay;osc.type="triangle";osc.frequency.value=freq;gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(.15*level,t+.02);gain.gain.exponentialRampToValueAtTime(.0001,t+duration);osc.connect(gain);gain.connect(ctx.destination);osc.start(t);osc.stop(t+duration+.02)}return true}catch{return false}}
