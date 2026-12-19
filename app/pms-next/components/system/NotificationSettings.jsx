"use client"
import ShiftSettings from "./ShiftSettings"
import s from "./pms-notification-center.module.css"
import {SOUND_CHOICES,REMINDER_CHOICES} from "./notificationSound"

export default function NotificationSettings({pid,uid,sound,soundReady,soundSaving,soundTest,realtimeStatus,realtimeLabel,updateSound,testSound,Icon,onBack}){
 return <section className={s.settingsBody} aria-label="Ajustes de notificaciones">
  <button data-pms-back type="button" className={s.settingsBack} onClick={onBack}>← Volver a notificaciones</button>
  <h3>Configuración de notificaciones</h3>
  <div className={s.settingsCard}>
   <div className={s.settingsRow}><div><b>Sonido de alertas</b><small>Activá o desactivá las alertas sonoras.</small></div><button type="button" aria-pressed={sound.enabled} disabled={!soundReady||soundSaving} onClick={()=>updateSound({enabled:!sound.enabled})}><Icon name={sound.enabled?"volume":"volumeOff"} size={16}/>{sound.enabled?"Activado":"Desactivado"}</button></div>
   <label className={s.settingsField}><b>Sonido</b><select aria-label="Sonido de notificaciones" value={sound.tone} disabled={!soundReady||soundSaving} onChange={event=>updateSound({tone:event.target.value})}>{SOUND_CHOICES.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
   <label className={s.settingsField}><b>Repetir alertas prioritarias cada</b><select aria-label="Intervalo de alertas prioritarias" value={sound.minutes} disabled={!soundReady||soundSaving} onChange={event=>updateSound({minutes:Number(event.target.value)})}>{REMINDER_CHOICES.map(minutes=><option key={minutes} value={minutes}>{minutes} min</option>)}</select></label>
   <button type="button" className={s.testSound} onClick={testSound} disabled={soundTest==="testing"}><Icon name={soundTest==="blocked"?"warning":soundTest==="ok"?"check":"play"} size={16}/>{soundTest==="ok"?"Sonido reproducido":soundTest==="blocked"?"Audio bloqueado":soundTest==="testing"?"Probando…":"Probar sonido"}</button>
  </div>
  <ShiftSettings key={pid+uid} pid={pid} uid={uid}/>
  <div className={s.settingsConnection}><span>Estado de conexión</span><b className={realtimeStatus==="connected"?s.connected:s.disconnected}>{realtimeLabel}</b></div>
 </section>
}
