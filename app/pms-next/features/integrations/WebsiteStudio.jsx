"use client"
import { useState, useEffect, useRef } from "react"
import { SiteFrame, Icon } from "./SiteFrame"
import { names, uid, moveBlock, picture, addColumn } from "./siteProject.mjs"
import s from "./project.module.css"
import WebsiteInspector from "./WebsiteInspector"

const rail = [
  ["add", "Agregar"],
  ["pages", "Páginas"],
  ["layers", "Capas"],
  ["design", "Tema"],
  ["media", "Contenido"],
  ["seo", "SEO"],
  ["blog", "Blog"],
  ["help", "Ayuda"],
]
const devices = [
  ["desktop", "Escritorio"],
  ["tablet", "Tablet"],
  ["mobile", "Celular"],
]
function Btn({ icon, title, ...props }) {
  return (
    <button type="button" title={title} aria-label={title} {...props}>
      <Icon name={icon} />
    </button>
  )
}
export default function WebsiteStudio(props) {
  const {
    start,
    exit,
    project,
    data,
    websiteDraft: site,
    setWebsiteDraft,
    draft,
    setDraft,
    onSaveDraft,
    onSave,
    saving,
    publication,
    siteUrl,
    onUpload,
    onRemoveGallery,
    feedback,
    canBook,
  } = props
  const dialog = useRef(null)
  const [panel, show] = useState(["canvas", "preview"].includes(start) ? "" : start),
    [preview, view] = useState(start === "preview"),
    [device, deviceTo] = useState("desktop"),
    [active, focus] = useState("inicio"),
    [selection, select] = useState(""),
    [past, history] = useState([]),
    [future, redo] = useState([]),
    [menu, expand] = useState(false),
    [message, tell] = useState(""),
    [dirty, mark] = useState(!site.studio_config?.builder)
  const page = project.pages.find((p) => p.id === active) || project.pages[0],
    items = page.blocks,
    block = items.find((b) => b.id === selection),
    media = [...new Set([draft.hero_url, ...(draft.gallery || []).map(picture)].filter(Boolean))]
  const theme = project.theme,
    deviceKey = device === "desktop" ? "base" : device
  useEffect(() => {
    if (!site.studio_config?.builder) setProject(project)
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    if (feedback) tell(feedback)
  }, [feedback])
  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => tell(""), 4800)
    return () => clearTimeout(t)
  }, [message])
  const snapshot = () => ({ project, draft, active,site })
  function remember() {
    mark(true)
    history((h) => [...h.slice(-39), snapshot()])
    redo([])
  }
  function setProject(next) {
    setWebsiteDraft((w) => ({
      ...w,
      studio_config: { ...w.studio_config, builder: next },
    }))
  }
  function update(changes) {
    remember()
    setProject({ ...project, ...changes })
  }
  function pages(change) {
    update({
      pages: project.pages.map((p) => (p === page ? { ...page, ...change } : p)),
    })
  }
  function blocks(next) {
    pages({ blocks: next })
  }
  function modify(change) {
    blocks(items.map((x) => (x === block ? { ...block, ...change } : x)))
  }
  function brand(change) {
    remember()
    setDraft((d) => ({ ...d, ...change }))
  }
  function jump(id) {
    focus(id)
    select("")
    show("")
    document.getElementById("site-preview")?.contentWindow?.scrollTo(0, 0)
  }
  function pick(id, tool = "style") {
    select(id)
    show(tool)
    expand(false)
  }
  function scroll(id) {
    requestAnimationFrame(() =>
      document
        .getElementById("site-preview")
        ?.contentDocument?.querySelector('[data-block="' + CSS.escape(id) + '"]')
        ?.scrollIntoView({ block: "center" }),
    )
  }
  function restore(list, from, to) {
    const prev = list.at(-1)
    if (!prev) return
    to((l) => [...l, snapshot()])
    from(list.slice(0, -1))
    setDraft(prev.draft)
    setWebsiteDraft(prev.site)
    jump(prev.active)
    mark(true)
  }
  const [cell, choose] = useState("main")
  function addSide(side) {
    const next = addColumn(block, side)
    modify({ cells: next.cells })
    choose(side === "left" ? next.cells[0].id : next.cells.at(-1).id)
    show("column")
  }
  function insert(kind, copy) {
    let row = copy
      ? { ...copy, id: uid() }
      : {
          id: uid(),
          kind,
          title: kind === "booking" ? "Reservar" : names[kind],
          body: "",
          style: {},
        }
    if (!copy && kind === "columns") row = addColumn({ ...row, title: "Título" }, "right")
    const next = items.slice()
    next.splice(block ? items.indexOf(block) + 1 : items.length, 0, row)
    blocks(next)
    pick(row.id, kind === "columns" ? "column" : "content")
    choose("main")
    scroll(row.id)
  }
  function newPage() {
    const id = uid()
    update({
      pages: [
        ...project.pages,
        {
          id,
          name: "Página " + (project.pages.length + 1),
          blocks: [
            {
              id: uid(),
              kind: "text",
              title: "Nueva página",
              body: "",
              style: {},
            },
          ],
        },
      ],
    })
    jump(id)
    show("pages")
  }
  function styleChange(key, value) {
    const base = block.style || {}
    modify({
      style:
        deviceKey === "base"
          ? { ...base, [key]: value }
          : { ...base, [device]: { ...base[device], [key]: value } },
    })
  }
  const tools = (b) => (
    <div data-tools="" className={s.floating}>
      <strong>{names[b.kind]}</strong>
      <button aria-pressed={panel === "content"} onClick={() => show("content")}>
        Contenido
      </button>
      <button aria-pressed={panel === "style"} onClick={() => show("style")}>
        Diseño
      </button>
      <Btn icon="add" title="Agregar debajo" onClick={() => show("add")} />
      {!["booking", "contact"].includes(b.kind) && (
        <Btn icon="pages" title="Duplicar" onClick={() => insert(b.kind, b)} />
      )}
      <button title="Subir" disabled={b === items[0]} onClick={() => blocks(moveBlock(items, b.id, -1))}>
        ↑
      </button>
      <button
        title="Bajar"
        disabled={b === items.at(-1)}
        onClick={() => blocks(moveBlock(items, b.id, 1))}
      >
        ↓
      </button>
      <Btn
        icon="remove"
        title="Eliminar bloque"
        disabled={items.length === 1 || (b.kind === "contact" && !data.booking_enabled)}
        onClick={() => {
          blocks(items.filter((x) => x !== b))
          pick("", "layers")
        }}
      />
    </div>
  )
  return (
    <dialog
      ref={dialog}
      className={s.studio}
      onCancel={(e) => {
        e.preventDefault()
        if (preview) view(false)
        else if (panel) show("")
        else exit()
      }}
    >
      <div className={s.bar}>
        <div>
          <Btn icon="menu" title="Menú del sitio" onClick={() => expand(!menu)} />
          <img src="/logo-habitacion-llena.png" alt="" />
          <b>Habitación Llena</b>
          <select aria-label="Página" value={page.id} onChange={(e) => jump(e.target.value)}>
            {project.pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className={s.devices}>
          {devices.map(([id, label]) => (
            <Btn
              key={id}
              title={label}
              icon={id}
              aria-pressed={device === id}
              onClick={() => deviceTo(id)}
            />
          ))}
        </div>
        <div>
          {!preview && (
            <>
              <Btn
                title="Deshacer"
                icon="undo"
                disabled={!past.length}
                onClick={() => restore(past, history, redo)}
              />
              <Btn
                title="Rehacer"
                icon="redo"
                disabled={!future.length}
                onClick={() => restore(future, redo, history)}
              />
              <Btn
                icon="save"
                title="Guardar borrador"
                disabled={saving}
                onClick={async () => {
                  if (await onSaveDraft()) mark(false)
                }}
              />
              {dirty && (
                <span aria-label="Sin guardar" title="Cambios sin guardar">
                  ●
                </span>
              )}
              {publication.live && (
                <Btn
                  title="Copiar enlace publicado"
                  icon="share"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(siteUrl)
                      tell("Enlace copiado")
                    } catch {
                      tell(siteUrl)
                    }
                  }}
                />
              )}
            </>
          )}
          <button onClick={() => view(!preview)}>{preview ? "Editar" : "Vista previa"}</button>
          {!preview && (
            <button
              className={s.gold}
              disabled={saving}
              onClick={async () => {
                if (await onSave(true)) mark(false)
              }}
            >
              {saving ? "Guardando…" : publication.live ? "Volver a publicar" : "Publicar"}
            </button>
          )}
          <Btn icon="home" title="Resumen del sitio" onClick={() => exit()} />
        </div>
      </div>
      {menu && (
        <div className={s.menu}>
          <button onClick={() => exit()}>Resumen del sitio</button>
          <button onClick={() => exit("versions")}>Historial de versiones</button>
          <button
            onClick={() => {
              show("help")
              expand(false)
            }}
          >
            Ayuda
          </button>
        </div>
      )}
      <div className={s.work}>
        {!preview && (
          <nav>
            {rail.map(([key, title]) => (
              <Btn
                key={key}
                title={title}
                icon={key}
                aria-pressed={panel === key}
                onClick={() => {
                  show(panel === key ? "" : key)
                  select("")
                  expand(false)
                }}
              />
            ))}
          </nav>
        )}
        <div className={s.screen}>
          <SiteFrame
            viewport={device}
            project={project}
            data={data}
            width={device === "desktop" ? "100%" : device === "tablet" ? "768px" : "390px"}
            pageId={page.id}
            go={jump}
            editing={!preview}
            selected={selection}
            tools={tools}
            onPick={pick}
            activeCell={panel === "column" ? cell : null}
            onCell={(id, key) => {
              pick(id, "column")
              choose(key)
            }}
            onAddSide={addSide}
          />
        </div>
        {!preview && panel && (
          <aside className={s.side}>
            <div>
              <small>
                {page.name} › {block ? names[block.kind] : "Sitio web"}
                {panel === "column" ? " › Columna" : ""}
              </small>
              <Btn
                icon="close"
                title="Cerrar panel"
                onClick={() => {
                  show("")
                  select("")
                }}
              />
            </div>
            <h3>{block ? names[block.kind] : rail.find(([key]) => key === panel)?.[1]}</h3>
            <WebsiteInspector
              {...{
                changeSettings:values=>{remember();setWebsiteDraft(w=>({...w,...values}))},
                panel,
                cell,
                choose,
                show,
                project,
                data,
                site,
                draft,
                saving,
                onUpload,
                onRemoveGallery,
                canBook,
                exit,
                page,
                items,
                block,
                media,
                theme,
                device,
                styleChange,
                blocks,
                brand,
                insert,
                jump,
                modify,
                pages,
                pick,
                remember,
                scroll,
                update,
                newPage,
              }}
            />
          </aside>
        )}
      </div>
      {message && (
        <div className={s.toast} role="status">
          {message}
        </div>
      )}
    </dialog>
  )
}
