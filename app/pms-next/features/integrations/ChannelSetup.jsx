import { usesHotelIdWizard } from "../../../../lib/distribution.mjs"
import {suggestMapping,suggestLimitedMapping} from "../../../../lib/channelMapping.mjs"
import { Selection, remoteRoom, remotePlan } from "./ChannelSelection"
import { useState, useEffect, useRef } from "react"
import { info } from "./ChannelDirectory"
import s from "./channelHub.module.css"
const steps = [
  "Cuenta del canal",
  "Mapeo de habitaciones",
  "Mapeo de planes tarifarios",
  "Ajuste de la tarifa base",
  "Configuración de moneda",
]
const zero = { amount: "0", unit: "+%" }
function Adjustment({ value = zero, label, onChange, currency }) {
  return (
    <div className={s.row}>
      <input
        aria-label={"Ajuste " + label}
        type="number"
        step="0.01"
        min="0"
        required
        value={value.amount}
        onChange={(e) => onChange({ ...value, amount: e.target.value })}
      />
      <select aria-label={"Operación " + label} value={value.unit} onChange={(e) => onChange({ ...value, unit: e.target.value })}>
        {["+%", "-%", "+", "-"].map((op) => (
          <option key={op} value={op}>
            {op.length === 1 ? op + " " + currency : op}
          </option>
        ))}
      </select>
    </div>
  )
}
export default function ChannelSetup({
  item,
  channel,
  initial,
  rooms,
  currency,
  close,
  connect,
  busy,
  canManage,
  prepared,
  mapping,
  problem,
  frame,
}) {
  const [step, go] = useState(Math.max(0, initial)),
    [guide, toggle] = useState(initial === -1),
    [q, find] = useState(""),
    [hotel, id] = useState(""),
    [data, set] = useState({}),
    [bulk, all] = useState(null),
    [money, select] = useState(channel?.currency || currency),
    [inventory, receive] = useState(null),
    [user, login] = useState(""),
    [password, secret] = useState("")
  const booking = item.code === "BDC",
    embedded = !usesHotelIdWizard(item.code),
    eligible = rooms.filter((r) => r.count > 0)
  const checked = useRef(false)
  async function check(value,review=false) {
    const result = await mapping({ action: "inspect", baseCurrency: currency, hotel: value, user, password })
    if (!result) return
    id(result.hotel)
    receive(result)
    select(result.currency || currency)
    const suggested = review==="limited" ? suggestLimitedMapping(eligible,result) : review==="1" ? suggestMapping(eligible,result) : null
    set(suggested||{})
    go(suggested?5:2)
  }
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_VERCEL_ENV !== "preview" || !booking || channel || !canManage || checked.current) return
    const example = new URLSearchParams(location.search).get("sandboxHotel")
    if (!/^\d{1,12}$/.test(example || "")) return
    checked.current = true
    id(example)
    go(1)
    check(example,new URLSearchParams(location.search).get('review'))
  }, [])
  const update = (r, values) => set({ ...data, [r.id]: { ...data[r.id], ...values } })
  const mapped = eligible.filter((r) => data[r.id]?.room?.trim())
  const visible = (step === 2 ? eligible : mapped).filter((r) => r.name.toLowerCase().includes(q.toLowerCase().trim()))
  const invalid = (a, base) =>
    a &&
    (!a.amount ||
      !/^\d{1,10}(\.\d{1,2})?$/.test(a.amount) ||
      +a.amount < 0 ||
      (a.unit === "-%" && +a.amount >= 100) ||
      (a.unit === "-" && +a.amount > 0 && !(base > +a.amount)))
  const error =
    step === 1 && !channel && !/^\d{1,20}$/.test(hotel)
      ? "Ingresá el ID numérico del alojamiento."
      : step === 2 && (!mapped.length || new Set(mapped.map((r) => data[r.id].room.trim().toLowerCase())).size !== mapped.length)
        ? "Indicá al menos una categoría del canal y evitá duplicados."
        : step === 3 && mapped.some((r) => !data[r.id].plan?.trim())
          ? "Configurá un plan por cada categoría elegida."
          : step === 4 && mapped.some((r) => invalid(data[r.id].adjust, r.base_price))
            ? "Revisá los importes y descuentos. La tarifa debe ser positiva."
            : ""
  function preview(r) {
    const { amount, unit } = data[r.id].adjust || zero
    const base = Number(r.base_price)
    if (!(base > 0) || invalid(data[r.id].adjust, base)) return "—"
    return (
      (base + (unit.startsWith("-") ? -1 : 1) * Number(amount) * (unit.endsWith("%") ? base / 100 : 1)).toLocaleString("es-AR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }) +
      " " +
      currency
    )
  }
  const logo = (
    <strong className={s.word} style={{ color: item.color }}>
      {booking ? (
        <>
          Booking<span style={{ color: "#43a6dc" }}>.com</span>
        </>
      ) : (
        item.name
      )}
    </strong>
  )
  const help = (
    <button aria-expanded={guide} onClick={() => toggle(!guide)}>
      {guide ? "Ocultar guía" : "Guía de configuración"}
    </button>
  )
  const testCurrency = inventory?.canTest && currency !== money && inventory.currency === money && !channel
    ? money : undefined
  const summary = (
    <div className={s.info}>
      <b>
        Revisá los vínculos antes de guardar · {item.name} {hotel} · {money}
      </b>
      {mapped.map((r) => (
        <p key={r.id}>
          {r.name} → {remoteRoom(inventory, data[r.id])?.title} · {remotePlan(inventory, data[r.id])?.title} · {data[r.id].occupancy}{" "}
          pers. · {(data[r.id].adjust || zero).unit} {(data[r.id].adjust || zero).amount} · {testCurrency ? "Plan de prueba " + money + " sin precio" : preview(r)}
        </p>
      ))}
      <small>Se guardarán únicamente las categorías y ocupaciones indicadas. La conexión quedará inactiva.</small>
    </div>
  )
  if (frame)
    return (
      <div className={s.handoff}>
        <iframe title="Gestión del canal" src={frame} referrerPolicy="no-referrer" />
      </div>
    )
  return (
    <>
      {!step && problem && (
        <p role="alert" className={s.alert}>
          {problem}
        </p>
      )}
      {guide && (
        <div className={s.info}>
          <b>Guía de configuración · {item.name}</b>
          <ol>
            <li>{item.guide}</li>
            {booking && (
              <>
                <li>
                  En{" "}
                  <a href="https://admin.booking.com/" target="_blank" rel="noreferrer">
                    Booking.com
                  </a>
                  , abrí Cuenta → Proveedor de conectividad. Buscá el proveedor indicado para tu conexión o elegí cambiar proveedor.
                </li>
                <li>
                  Revisá los permisos de reservas, tarifas y disponibilidad y el acuerdo XML. Solo el titular debe aceptar las condiciones
                  en la extranet.
                </li>
                <li>
                  Verificá si la activación es automática o manual antes de enviar la solicitud. Esperá la confirmación del proveedor y
                  revisá el correo y la extranet.
                </li>
              </>
            )}
            {embedded && <li>Abrí la configuración. Si el canal ya figura, editá la conexión existente. Si es nuevo, elegí Crear y seleccioná {item.name}.</li>}
            <li>{["GHA", "HOP"].includes(item.code)
              ? "Elegí los planes tarifarios que vas a ofrecer y verificá el precio final por ocupación."
              : "Relacioná cada categoría con su equivalente y comprobá los planes tarifarios, los ajustes y la moneda."}</li>
            <li>
              Antes de confirmar el cambio de proveedor, revisá cupos, reservas vigentes y restricciones. Después verificá el calendario
              del canal.
            </li>
          </ol>
          <button onClick={() => toggle(false)}>Volver</button>
        </div>
      )}
      {!step ? (
        <div className={s.split}>
          <div>
            <h2>Primeros pasos</h2>
            <b>Sobre {item.name}</b>
            <p>{info[item.code][0]}</p>
            <b>Qué revisar antes de conectar</b>
            <div className={s.checks}>
              {[
                "Disponibilidad",
                "Tarifas base",
                "Cierres de ventas",
                "Cupos por categoría",
                "Planes tarifarios",
                "Moneda del canal",
              ].map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
          </div>
          <div>
            {logo}
            <h3>Conectá {item.name}</h3>
            <p>{embedded ? item.guide : `¿Ya tenés una cuenta en ${item.name}?`}</p>
            {canManage ? (
              <>
                <button
                  className={s.gold}
                  disabled={busy || !eligible.length}
                  onClick={() => (channel || embedded ? connect(item) : go(1))}
                >
                  {channel ? "Administrar" : embedded ? "Abrir configuración" : "Habilitar canal"}
                </button>
                {!eligible.length && <p>Primero habilitá habitaciones para venta online.</p>}
              </>
            ) : (
              <p>Necesitás permisos de gestión.</p>
            )}
            {booking && (
              <>
                <p>¿Todavía no tenés cuenta?</p>
                <a href="https://join.booking.com/" target="_blank" rel="noreferrer">
                  Crear cuenta
                </a>
              </>
            )}
            {help}
          </div>
        </div>
      ) : (
        <>
          <div className={s.track} aria-label={"Paso " + step + " de 5"}>
            {steps.map((t, i) => (
              <span key={t} data-on={i < step} aria-current={i + 1 === step ? "step" : undefined}>
                {t}
              </span>
            ))}
          </div>
          <div className={s.stage} key={step}>
            <div className={s.line}>
              <h2>{steps[step - 1]}</h2>
              {help}
            </div>
            <p>
              {step === 1
                ? "Consultá las categorías y los planes disponibles en el canal."
                : item.name +
                  " · " +
                  hotel +
                  " · " +
                  money +
                  " · " +
                  inventory.pricing +
                  " · " +
                  inventory.rooms.length +
                  " categorías disponibles"}{" "}
              {prepared ? "" : "Al guardar se prepararán las categorías y tarifas del alojamiento."}
            </p>
            {step === 1 ? (
              <div className={s.split}>
                <div>
                  <p className={s.info}>{item.guide}</p>
                  <p>Verificá que los planes que querés vender estén activos y correspondan a este alojamiento.</p>
                </div>
                <div>
                  {logo}
                  {channel ? (
                    <b>{channel.name}</b>
                  ) : (
                    <label>
                      ID del alojamiento *
                      <input
                        disabled={busy}
                        value={hotel}
                        inputMode="numeric"
                        maxLength={20}
                        onChange={(e) => {
                          id(e.target.value.trim())
                          receive(null)
                        }}
                      />
                    </label>
                  )}
                  {item.code === "DDC" && (
                    <>
                      <label>
                        Usuario{" "}
                        <input
                          autoComplete="off"
                          disabled={busy}
                          value={user}
                          onChange={(e) => {
                            login(e.target.value)
                            receive(null)
                          }}
                        />
                      </label>
                      <label>
                        Contraseña{" "}
                        <input
                          disabled={busy}
                          type="password"
                          autoComplete="off"
                          value={password}
                          onChange={(e) => {
                            secret(e.target.value)
                            receive(null)
                          }}
                        />
                      </label>
                    </>
                  )}
                </div>
              </div>
            ) : step === 5 ? (
              <>
                <p className={s.info}>
                  La moneda debe coincidir con la extranet de {item.name}. El hotel usa {currency}.
                </p>
                <label>
                  Moneda del canal{" "}
                  <select disabled={!!inventory.currency || !!channel?.currency} value={money} onChange={(e) => select(e.target.value)}>
                    {[
                      ...new Set(
                        [money, currency, channel?.currency, "ARS", "USD", "EUR", "BRL", "UYU", "CLP", "MXN", "COP", "PEN"].filter(
                          Boolean,
                        ),
                      ),
                    ].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                {testCurrency ? (
                  <p role="status">Al guardar se crearán o reutilizarán planes de prueba en {money} con venta cerrada. Los precios en {currency} se conservan sin convertir. Usá ajustes en cero.</p>
                ) : currency !== money && (
                  <p role="alert">Verificá la conversión en la conexión antes de vender. La vista previa sigue en {currency}.</p>
                )}
                {mapped.some(r=>data[r.id].occupancy<r.adults)&&<p role="alert">Ocupación reducida. Revisá cada categoría y el número de personas antes de guardar. La capacidad del PMS se mantiene.</p>}
                {summary}
              </>
            ) : (
              <>
                <p className={s.info}>
                  {step === 2
                    ? "Elegí una categoría por tipo. Las opciones sin ocupación compatible aparecen deshabilitadas. Dejá en blanco las categorías que no quieras vincular."
                    : step === 3
                      ? "Elegí el plan y la ocupación que querés vender con la tarifa BAR. Las demás ocupaciones quedan sin vincular."
                      : "Ajustá por importe o porcentaje. La vista previa usa la tarifa base del hotel, sin restricciones ni cambios por fecha."}
                </p>
                <div className={s.row}>
                  <input type="search" placeholder="Buscar alojamiento" value={q} onChange={(e) => find(e.target.value)} />
                  {step === 4 && (
                    <>
                      <button onClick={() => all(zero)}>Ajustar todas</button>
                      <button
                        onClick={() => {
                          all(null)
                          set(Object.fromEntries(Object.entries(data).map(([k, v]) => [k, { ...v, adjust: zero }])))
                        }}
                      >
                        Limpiar todas
                      </button>
                    </>
                  )}
                </div>
                {bulk && (
                  <div className={s.info}>
                    <b>Ajustar todas las tarifas base</b>
                    <Adjustment label="general" currency={currency} value={bulk} onChange={all} />
                    <button
                      disabled={mapped.some((r) => invalid(bulk, r.base_price))}
                      onClick={() => {
                        set(Object.fromEntries(Object.entries(data).map(([k, v]) => [k, { ...v, adjust: bulk }])))
                        all(null)
                      }}
                    >
                      Aplicar
                    </button>{" "}
                    <button onClick={() => all(null)}>Cancelar</button>
                  </div>
                )}
                <div className={s.scroll}>
                  <table>
                    <thead>
                      <tr>
                        <th>Habitación Llena</th>
                        <th>Alojamiento del canal</th>
                        {step === 3 && <th>Plan tarifario del canal</th>}
                        {step === 4 && (
                          <>
                            <th>Ajuste de tarifa base</th>
                            <th>Vista previa</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((r) => (
                        <tr key={r.id}>
                          <td>
                            {r.name}
                            {step === 3 && <p>BAR · {r.name}</p>}
                          </td>
                          <td>
                            {step === 2 ? (
                              <Selection {...{ inventory, r, step, update }} row={data[r.id]} />
                            ) : (
                              remoteRoom(inventory, data[r.id])?.title
                            )}
                          </td>
                          {step === 3 && (
                            <td>
                              <Selection {...{ inventory, r, step, update }} row={data[r.id]} />
                            </td>
                          )}
                          {step === 4 && (
                            <>
                              <td>
                                <Adjustment
                                  label={r.name}
                                  currency={currency}
                                  value={data[r.id].adjust}
                                  onChange={(adjust) => update(r, { adjust })}
                                />
                              </td>
                              <td>{preview(r)}</td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!visible.length && <p>Sin coincidencias.</p>}
              </>
            )}
          </div>
          <div className={s.footer}>
            <small role="status">{problem || (step>1 && inventory?.storageReady===false ? "Inventario recibido. El guardado requiere restablecer el acceso del servidor a la base del hotel." : error)}</small>
            <button
              disabled={busy}
              onClick={() => {
                all(null)
                find("")
                go(step - 1)
              }}
            >
              ‹ Anterior
            </button>
            <button disabled={busy} onClick={close}>
              Salir de la configuración
            </button>
            <button
              className={s.gold}
              disabled={busy || (step===5 && inventory?.storageReady===false) || !canManage || !!error || !!bulk || (item.code === "DDC" && (!user || !password))}
              onClick={() => {
                find("")
                if (step === 1 && !inventory) return check(hotel)
                if (step !== 5) return go(step + 1)
                mapping({
                  action: "save",
                  testCurrency,
                  hotel,
                  user,
                  password,
                  currency: money,
                  baseCurrency: currency,
                  pricing: inventory.pricing,
                  rows: mapped.map((r) => ({ ...data[r.id], id: r.id, adjust: data[r.id].adjust || zero })),
                })
              }}
            >
              {busy ? "Procesando…" : step === 5 ? "Guardar sin activar" : step === 1 && !inventory ? "Consultar canal" : "Continuar ›"}
            </button>
          </div>
        </>
      )}
    </>
  )
}
