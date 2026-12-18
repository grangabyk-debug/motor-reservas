"use client"
import { useState, useEffect } from "react"
import {
  fonts,
  blockStyle,
  picture,
  columnLayout,
  columnsOf,
  supportsColumns,
} from "./siteProject.mjs"
import BookingEngine from "../../../book/[slug]/BookingEngine"
import c from "./projectCanvas.module.css"

function date(offset) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-")
}
function Finder({ data, preview, block }) {
  const [adults, setAdults] = useState(2),
    [ages, setAges] = useState([]),
    [search, setSearch] = useState(null),
    [arrival, setArrival] = useState(date(0))
  const counter = (label, value, change, min, max) => (
    <div>
      <strong>{label}</strong>
      <div className={c.count}>
        <button
          type="button"
          aria-label={"Restar " + label}
          disabled={value <= min}
          onClick={() => change(value - 1)}
        >
          −
        </button>
        {value}
        <button
          type="button"
          aria-label={"Sumar " + label}
          disabled={value >= max}
          onClick={() => change(value + 1)}
        >
          +
        </button>
      </div>
    </div>
  )
  return (
    <>
      <form
        className={c.finder}
        onSubmit={(e) => {
          e.preventDefault()
          const out = e.currentTarget.elements.departure
          if (out.value <= arrival) {
            out.setCustomValidity("La salida debe ser posterior al ingreso.")
            out.reportValidity()
            return
          }
          setSearch({
            checkIn: arrival,
            checkOut: out.value,
            guests: adults + ages.length,
            ages: ages.map((n) => Number(n) * 12),
          })
        }}
      >
        <label>
          Entrada
          <input
            required
            type="date"
            min={date(0)}
            value={arrival}
            onChange={(e) => {
              setArrival(e.target.value)
              e.target.form.elements.departure.setCustomValidity("")
            }}
          />
        </label>
        <label>
          Salida
          <input
            required
            name="departure"
            type="date"
            min={arrival}
            defaultValue={date(1)}
            onChange={(e) => e.target.setCustomValidity("")}
          />
        </label>
        {counter("Adultos", adults, setAdults, 1, 20 - ages.length)}
        {counter(
          "Menores",
          ages.length,
          (n) => setAges(Array.from({ length: n }, (_, i) => ages[i] ?? "")),
          0,
          20 - adults,
        )}
        <button className={c.cta}>{block.title || "Reservar"}</button>
        {ages.map((a, i) => (
          <label key={i}>
            Edad del menor {i + 1}
            <select
              required
              value={a}
              onChange={(e) =>
                setAges(ages.map((v, j) => (i === j ? e.target.value : v)))
              }
            >
              <option value="">Elegir edad</option>
              {Array.from({ length: 18 }, (_, n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        ))}
      </form>
      {search &&
        (preview ? (
          <p role="status">
            Vista previa · {search.guests} huéspedes · {search.checkIn} —{" "}
            {search.checkOut}
          </p>
        ) : (
          <BookingEngine
            embedded
            key={JSON.stringify(search)}
            slug={data.slug}
            initialSearch={search}
          />
        ))}
    </>
  )
}
export default function ProjectCanvas({
  viewport,
  project,
  data,
  pageId,
  go,
  preview = false,
  editing = false,
  selected,
  onPick,
  activeCell,
  onCell,
  onAddSide,
  tools,
}) {
  const [current, setCurrent] = useState("inicio"),
    [measured, setDevice] = useState("desktop"),
    [expanded, expand] = useState(false)
  useEffect(() => {
    const host =
      document.getElementById("site-preview")?.contentWindow || window
    const resize = () =>
      setDevice(
        host.innerWidth < 600
          ? "mobile"
          : host.innerWidth < 960
            ? "tablet"
            : "desktop",
      )
    resize()
    host.addEventListener("resize", resize)
    return () => host.removeEventListener("resize", resize)
  }, [])
  useEffect(() => {
    if (go) return
    const route = () => setCurrent(location.hash.slice(1))
    route()
    window.addEventListener("hashchange", route)
    return () => window.removeEventListener("hashchange", route)
  }, [go])
  const device = viewport || measured
  const pages = project.pages,
    page = pages.find((p) => p.id === (pageId || current)) || pages[0],
    theme = project.theme,
    photos = (data.gallery || []).map(picture).filter(Boolean),
    name = data.name || data.display_name
  const canBook = !!data.booking_enabled
  const blocks = page.blocks.filter(
    (b) => !b.hidden && (canBook || b.kind !== "booking"),
  )
  const anchor = canBook ? "booking" : "contact",
    target = pages.find((p) =>
      p.blocks.some((b) => !b.hidden && b.kind === anchor),
    )
  function visit(p, id) {
    expand(false)
    if (go) go(p.id)
    else {
      setCurrent(p.id)
      history.replaceState(null, "", "#" + p.id)
    }
    requestAnimationFrame(() => {
      const doc = go
        ? document.getElementById("site-preview")?.contentDocument
        : document
      const el = doc?.getElementById(id || "site-top")
      el?.scrollIntoView({ block: "start" })
    })
  }
  const reserve = target ? (
    <button className={c.cta} onClick={() => visit(target, anchor)}>
      {canBook ? "Reservar" : "Consultar"}
    </button>
  ) : null
  const heading = (b) => (
    <>
      {b.title && <h2>{b.title}</h2>}
      {b.body && <p>{b.body}</p>}
    </>
  )
  function content(b) {
    if (supportsColumns(b.kind)) {
      const hero = b.kind === "hero",
        background = b.image || data.hero_url || photos[0],
        list = columnsOf(b),
        active = editing && selected === b.id
      return (
        <>
          {hero && background && <img src={background} alt="" />}
          <div className={c.columns} style={columnLayout(b, device)}>
            {list.map((col) => {
              const main = col.id === "main",
                item = main ? b : col
              return (
                <div
                  key={col.id}
                  className={c.cell}
                  data-cell={col.id}
                  data-selected={active && activeCell === col.id}
                  style={blockStyle(col, device)}
                >
                  {hero && main ? (
                    <>
                      <h1>{b.title || name}</h1>
                      {b.body && <p>{b.body}</p>}
                    </>
                  ) : (
                    <>
                      {item.image && (
                        <img src={item.image} alt={item.title || ""} />
                      )}
                      {heading(item)}
                    </>
                  )}
                </div>
              )
            })}
            {active &&
              list.length < 4 &&
              ["left", "right"].map((side, i) => (
                <button
                  type="button"
                  data-tools=""
                  key={side}
                  aria-label={
                    i
                      ? "Agregar columna a la derecha"
                      : "Agregar columna a la izquierda"
                  }
                  className={c.plus}
                  style={{ [side]: -13 }}
                  onClick={() => onAddSide(side)}
                >
                  +
                </button>
              ))}
          </div>
        </>
      )
    }
    switch (b.kind) {
      case "booking":
        return <Finder data={data} block={b} preview={preview} />
      case "rooms":
        return (
          <>
            {heading(b)}
            <div className={c.cards}>
              {(data.website_room_types || []).map((r, i) => (
                <article key={r.name}>
                  {photos.length > 0 && (
                    <img src={photos[i % photos.length]} alt={r.name} />
                  )}
                  <h3>{r.name}</h3>
                  <small>Hasta {r.capacity} personas</small>
                  <p>{r.description}</p>
                  {reserve}
                </article>
              ))}
            </div>
          </>
        )
      case "gallery":
        return (
          <>
            {heading(b)}
            <div className={c.cards}>
              {photos.map((url, i) => (
                <img key={i} alt={name + " · " + (i + 1)} src={url} />
              ))}
            </div>
          </>
        )
      case "blog":
        return (
          <>
            {heading(b)}
            <div className={c.cards}>
              {project.posts.map((p) => (
                <article key={p.id}>
                  {p.image && <img src={p.image} alt="" />}
                  <h3>{p.title}</h3>
                  <p>{p.body}</p>
                </article>
              ))}
            </div>
          </>
        )
      case "contact":
        return (
          <>
            {heading(b)}
            <p>
              {name} {data.city}
            </p>
            {data.contact_email && (
              <a href={"mailto:" + data.contact_email}>{data.contact_email}</a>
            )}{" "}
            {data.contact_phone && (
              <a href={"tel:" + data.contact_phone}>{data.contact_phone}</a>
            )}
          </>
        )
      default:
        return (
          <>
            {b.image && <img src={b.image} alt={b.title} />} {heading(b)}
            {(data.website_studio_config?.[b.kind] || []).map?.((x, i) => (
              <div key={i}>
                <b>{x.question || x.name || x.title}</b>
                <p>{x.answer || x.text}</p>
              </div>
            ))}
          </>
        )
    }
  }
  return (
    <div
      id="site-top"
      className={c.site}
      style={{
        "--brand": theme.primary,
        "--paper": theme.paper,
        "--face": fonts[theme.font],
      }}
    >
      <header className={c.nav}>
        <button className={c.brand} onClick={() => visit(pages[0])}>
          {data.logo_url ? <img alt={name} src={data.logo_url} /> : name}
        </button>
        <button
          className={c.mobile}
          aria-label="Menú"
          onClick={() => expand(!expanded)}
        >
          ☰
        </button>
        <nav data-open={expanded}>
          {pages.slice(1).map((p) => (
            <button key={p.id} onClick={() => visit(p)}>
              {p.name}
            </button>
          ))}
          {blocks
            .filter((b) =>
              ["rooms", "about", "gallery", "blog", "contact"].includes(b.kind),
            )
            .map((b) => (
              <button key={b.id} onClick={() => visit(page, b.id)}>
                {b.title}
              </button>
            ))}
        </nav>
        {reserve}
      </header>
      {blocks.map((b) => (
        <section
          id={["booking", "contact"].includes(b.kind) ? b.kind : b.id}
          key={b.id}
          data-block={b.id}
          data-kind={b.kind}
          data-effect={b.style?.[device]?.effect ?? b.style?.effect}
          data-active={editing && selected === b.id}
          data-edit={editing}
          style={{
            ...blockStyle(b, device),
            "--face":
              fonts[b.style?.[device]?.font || b.style?.font] ||
              fonts[theme.font],
          }}
          tabIndex={editing ? 0 : undefined}
          onKeyDown={(e) => {
            if (editing && e.target === e.currentTarget && e.key === "Enter")
              onPick(b.id)
          }}
          onClickCapture={(e) => {
            if (editing && !e.target.closest("[data-tools]")) {
              e.preventDefault()
              e.stopPropagation()
              const cell = e.target.closest("[data-cell]")
              if (
                cell &&
                (b.cells?.length > 1 || (activeCell && selected === b.id))
              )
                onCell(b.id, cell.dataset.cell)
              else onPick(b.id)
            }
          }}
        >
          {editing && selected === b.id && tools(b)}
          {content(b)}
        </section>
      ))}
    </div>
  )
}
