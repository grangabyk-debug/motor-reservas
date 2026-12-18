"use client"
import { useState, useEffect } from "react"
import { fonts, blockStyle, picture, columnLayout, columnsOf, supportsColumns } from "./siteProject.mjs"
import { publicPromotions, categoryOffers } from "./webOffers.mjs"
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
    const host = document.getElementById("site-preview")?.contentWindow || window
    const resize = () =>
      setDevice(host.innerWidth < 600 ? "mobile" : host.innerWidth < 960 ? "tablet" : "desktop")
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
  const [request, requestType] = useState(null)
  const [inventory, report] = useState(null)
  useEffect(() => {
    if (!inventory) return
    const timer = setTimeout(() => report(null), 120000)
    return () => clearTimeout(timer)
  }, [inventory])
  const canBook = !!data.booking_enabled
  const blocks = page.blocks.filter((b) => !b.hidden && (canBook || b.kind !== "booking"))
  const anchor =
      canBook && pages.some((p) => p.blocks.some((b) => !b.hidden && b.kind === "booking"))
        ? "booking"
        : "contact",
    target = pages.find((p) => p.blocks.some((b) => !b.hidden && b.kind === anchor))
  const booking = canBook && target?.blocks.find((b) => b.kind === "booking" && !b.hidden)
  const offers = booking?.promotions === false ? [] : publicPromotions(data, date(0))
  function reserveType(type) {
    requestType({ type })
    visit(target, anchor)
  }
  function visit(p, id) {
    expand(false)
    if (go) go(p.id)
    else {
      setCurrent(p.id)
      history.replaceState(null, "", "#" + p.id)
    }
    requestAnimationFrame(() => {
      const doc = go ? document.getElementById("site-preview")?.contentDocument : document
      const el = doc?.getElementById(id || "site-top")
      el?.scrollIntoView({ block: "start" })
    })
  }
  const reserve = target ? (
    <button className={c.cta} onClick={() => visit(target, anchor)}>
      {booking ? "Reservar" : "Consultar"}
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
                      {item.image && <img src={item.image} alt={item.title || ""} />}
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
                  aria-label={i ? "Agregar columna a la derecha" : "Agregar columna a la izquierda"}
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
        return (
          <>
            {offers.length > 0 && b.promotions !== false && (
              <div className={c.cards}>
                {offers.map((v) => (
                  <article key={v.id}>
                    {v.image_url && <img src={v.image_url} alt="" />}
                    <h3>{v.name}</h3>
                    <p>{v.description}</p>
                    <small>{v.commercial_conditions}</small>
                    {v.room_type && data.website_room_types?.some((r) => r.name === v.room_type) && (
                      <button className={c.cta} onClick={() => reserveType(v.room_type)}>
                        Ver categoría · {v.room_type}
                      </button>
                    )}
                  </article>
                ))}
              </div>
            )}
            <BookingEngine
              embedded
              previewConfig={preview ? data : null}
              initialSearch={{ guests: 2 }}
              slug={data.slug}
              siteRequest={request}
              siteLabel={b.title}
              onInventory={report}
            />
          </>
        )
      case "rooms":
        return (
          <>
            {heading(b)}
            <div className={c.cards}>
              {(data.website_room_types || [])
                .filter((r) => data.room_type_rules?.[r.name]?.enabled !== false)
                .map((r, i) => {
                  const quote = booking && categoryOffers(inventory, r.name)
                  return (
                    <article key={r.name}>
                      {photos.length > 0 && <img src={photos[i % photos.length]} alt={r.name} />}
                      <h3>{r.name}</h3>
                      <small>Hasta {r.capacity} personas</small>
                      <p>{r.description}</p>
                      {quote && (
                        <div aria-live="polite">
                          <small>
                            {inventory.checkIn} → {inventory.checkOut} · {inventory.guests} personas
                          </small>
                          <p>
                            {!quote.available
                              ? "Sin disponibilidad"
                              : quote.from == null
                                ? "Disponible"
                                : "Disponible desde " +
                                  new Intl.NumberFormat("es-AR", {
                                    style: "currency",
                                    currency: inventory.currency,
                                  }).format(quote.from)}
                          </p>
                          {booking?.promotions !== false && quote.plans.length > 0 && (
                            <small>{quote.plans.join(" · ")}</small>
                          )}
                        </div>
                      )}
                      {booking ? (
                        <button
                          className={c.cta}
                          aria-label={
                            (quote && !quote.available ? "Cambiar fechas para " : "Reservar ") + r.name
                          }
                          onClick={() => reserveType(r.name)}
                        >
                          {quote && !quote.available ? "Cambiar fechas" : "Reservar"}
                        </button>
                      ) : (
                        reserve
                      )}
                    </article>
                  )
                })}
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
            {data.contact_email && <a href={"mailto:" + data.contact_email}>{data.contact_email}</a>}{" "}
            {data.contact_phone && <a href={"tel:" + data.contact_phone}>{data.contact_phone}</a>}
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
        <button className={c.mobile} aria-label="Menú" onClick={() => expand(!expanded)}>
          ☰
        </button>
        <nav data-open={expanded}>
          {pages.slice(1).map((p) => (
            <button key={p.id} onClick={() => visit(p)}>
              {p.name}
            </button>
          ))}
          {blocks
            .filter((b) => ["rooms", "about", "gallery", "blog", "contact"].includes(b.kind))
            .map((b) => (
              <button key={b.id} onClick={() => visit(page, b.id)}>
                {b.title}
              </button>
            ))}
        </nav>
        {reserve}
      </header>
      {booking && data.floating_booking_enabled !== false && (
        <button
          className={c.floatBook}
          data-position={data.floating_booking_position}
          onClick={() => visit(target, anchor)}
        >
          {data.floating_booking_label?.trim() || "Reservar"}
        </button>
      )}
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
            "--face": fonts[b.style?.[device]?.font || b.style?.font] || fonts[theme.font],
          }}
          tabIndex={editing ? 0 : undefined}
          onKeyDown={(e) => {
            if (editing && e.target === e.currentTarget && e.key === "Enter") onPick(b.id)
          }}
          onClickCapture={(e) => {
            if (editing && !e.target.closest("[data-tools]")) {
              e.preventDefault()
              e.stopPropagation()
              const cell = e.target.closest("[data-cell]")
              if (cell && (b.cells?.length > 1 || (activeCell && selected === b.id)))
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
