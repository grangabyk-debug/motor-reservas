import { useCallback, useEffect, useState } from "react"
import hub from "./channelHub.module.css"
import s from "./despegar.module.css"

function date(value) {
  const [, mm, dd] = value.split("-")
  return dd + "/" + mm
}

export default function DespegarSetup({ propertyId, canManage, send }) {
  const [trial, setTrial] = useState(null)
  const [remote, setRemote] = useState(null)
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")
  const check = useCallback(async (action) => {
    if (!canManage) return
    setBusy(action)
    setError("")
    setRemote(null)
    if (action === "trial") setTrial(null)
    try {
      const result = await send("despegar", propertyId, { action })
      if (action === "trial") setTrial(result)
      else setRemote(result.data)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy("")
    }
  }, [propertyId, canManage, send])
  useEffect(() => { check("trial") }, [check])
  const passed = trial?.results.filter(r => !r.issue) || []
  const money = trial && new Intl.NumberFormat("es-AR", { style:"currency", currency:trial.currency, currencyDisplay:"code" })
  return (
    <section className={s.wrapper} aria-label="Pruebas de Despegar">
      <div className={s.body}>
        <div className={s.main}>
          <small>HABITACIÓN LLENA · SIMULACIÓN</small>
          <h2>Tarifas y disponibilidad</h2>
          <p>Usamos el inventario del PMS para ensayar una reserva de dos noches, acortarla a una y cancelarla. Los cambios duran solo durante la prueba.</p>
          {!canManage && <p>Se necesita un perfil de gestión para hacer la prueba.</p>}
          {busy === "trial" && <p role="status">Verificando las categorías del alojamiento…</p>}
          {trial && (
            <>
              <div className={s.summary} role="status">
                <b>{passed.length} de {trial.results.length} categorías verificadas</b>
                <span>Del {date(trial.start)} al {date(trial.end)}</span>
              </div>
              {trial.results.length === 0 ? <p>No hay categorías habilitadas para distribución.</p> : (
                <div className={s.rows}>
                  <div className={s.row}><strong>Categoría</strong><strong>Primera noche</strong><strong>Cupo final</strong></div>
                  {trial.results.map((r,i) => (
                    <div className={s.row} key={i}>
                      <b>{r.name}</b>
                      {r.issue ? <span className={s.issue}>{r.issue}</span> : (
                        <><span>{money.format(r.rate)}</span><span>{r.restored} de {r.capacity}</span></>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {passed.length > 0 && <p className={s.result}>
                {passed.reduce((a,r)=>a+r.revisions,0)} eventos simulados · Sin duplicados · Cupos restablecidos
              </p>}
            </>
          )}
          {canManage && <button disabled={!!busy} onClick={()=>check("trial")}>Repetir simulación</button>}
        </div>
        <aside>
          <small>DESPEGAR · API DIRECTA</small>
          <h2>Conexión de prueba</h2>
          {!remote && <b>{trial?.ready ? "Acceso de prueba configurado" : trial ? "Pendiente de credenciales" : "Sin verificar"}</b>}
          {trial && !trial.ready && <p>Despegar debe habilitar el acceso de desarrollo para Habitación Llena y autorizar un hotel de prueba.</p>}
          {trial?.ready && <>
            <p>Consultá el hotel, las habitaciones, los planes, el inventario y las reservas recientes del entorno de pruebas.</p>
            <button className={hub.gold} disabled={!!busy} onClick={()=>check("read")}>
              {busy === "read" ? "Consultando…" : "Consultar Despegar"}
            </button>
          </>}
          {remote && <div role="status">
            <b>Consulta de prueba recibida</b>
            {remote.rooms.map((room,i)=><p key={i}>{room.name} · {room.plans} planes</p>)}
            <p>{remote.inventory} registros de inventario · {remote.rates} precios del primer plan · {remote.reservations} eventos de reserva</p>
          </div>}
          <p>Este modo no publica tarifas, no abre ventas y no guarda reservas en el calendario.</p>
          <a href="https://channel.despegar.com/portal/documentation/faq" target="_blank" rel="noopener noreferrer">Requisitos de Despegar ↗</a>
        </aside>
      </div>
      {error && <p className={hub.alert} role="alert">{error}</p>}
    </section>
  )
}
