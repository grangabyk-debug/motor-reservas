"use client"
import { useEffect, useState } from "react"
import { supabase } from "../../../../lib/supabase"

export default function SandboxStatus({hub, propertyId, send}) {
  const [manual, setManual] = useState("")
  async function recover() {
    setManual("Procesando…")
    try {
      const {count} = await send("crs", propertyId)
      setManual("Revisiones recibidas · " + count)
    } catch (e) {
      setManual(e.message)
    }
  }

  const [run, setRun] = useState(hub.diagnostics?.automatic)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let disposed = false
    async function read() {
      const { data } = await supabase.from("hotel_channel_hubs").select("diagnostics")
        .eq("id", hub.id).eq("external_property_id", hub.external_property_id).maybeSingle()
      if (!disposed) {
        setNow(Date.now())
        if (data) setRun(data.diagnostics?.automatic)
      }
    }
    document.addEventListener("visibilitychange", read)
    const timer = setInterval(read, 30000)
    return () => { disposed = true; clearInterval(timer); document.removeEventListener("visibilitychange", read) }
  }, [hub.id, hub.external_property_id])
  const stale = run && now - Date.parse(run.at) > 180000
  const state = !run ? "Sin comprobaciones automáticas registradas" :
    stale ? "Sin respuesta reciente" : run.error ? "Sincronización interrumpida" :
    run.phase === "verified" ? "Tarifas y cupos verificados con ventas cerradas" : "Verificando tarifas y cupos en Channex"
  return (
    <div role="status" style={{flexBasis:"100%"}}>
      <strong>Booking CRS · Prueba automática</strong>
      {run?.runner === "preview" && <p>Sincronización de respaldo mientras Distribución esté abierta.</p>}
      <p>{state}{run?.at && " · Último control " + new Date(run.at).toLocaleString("es-AR", {hour12:false})}</p>
      {run?.received != null && <p>Último control de reservas · {run.received} revisiones recibidas · {run.pending} pendientes</p>}
      {run?.missing > 0 && <p>Hay fechas sin tarifa válida. Se mantienen sin cupo.</p>}
      {run?.error === "credentials" ? <p>Falta la clave del proceso en segundo plano. Mantené Distribución abierta para usar el respaldo.</p> :
        run?.error && <p>Revisá la conexión y el mapeo. El sistema volverá a intentarlo automáticamente.</p>}
      {(!run || stale || run.error) && (
        <details>
          <summary>Recuperación manual de reservas</summary>
          <button disabled={manual === "Procesando…"} onClick={recover}>Consultar reservas pendientes</button>
          <p>{manual}</p>
        </details>
      )}
    </div>
  )
}
