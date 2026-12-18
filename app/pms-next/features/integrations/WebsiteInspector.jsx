import ColumnInspector from "./ColumnInspector"
import { Icon } from "./SiteFrame"
import { names, uid, moveBlock, supportsColumns } from "./siteProject.mjs"
import s from "./project.module.css"
const fonts = [
  ["serif", "Clásica"],
  ["sans", "Sin serif"],
  ["modern", "Moderna"],
]
function Field({ label, value, change, type = "text", options, ...rest }) {
  const input = {
    value: value ?? "",
    onChange: (e) => change(type === "range" ? Number(e.target.value) : e.target.value),
    ...rest,
  }
  return (
    <label>
      {label}
      {type === "range" ? " · " + value : ""}
      {options ? (
        <select {...input}>
          {options.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      ) : type === "area" ? (
        <textarea {...input} />
      ) : (
        <input type={type} {...input} />
      )}
    </label>
  )
}
export default function WebsiteInspector({
  changeSettings,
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
}) {
  const style = { ...block?.style, ...block?.style?.[device] }
  const change = (label, key, type, fallback, rest = {}) => (
    <Field
      label={label}
      type={type}
      value={style[key] ?? fallback}
      change={(v) => styleChange(key, v)}
      {...rest}
    />
  )
  const gallery = (fn) => (
    <div className={s.gallery}>
      {media.map((url) => (
        <button key={url} onClick={() => fn(url)}>
          <img alt="Elegir foto" src={url} />
        </button>
      ))}
    </div>
  )
  const widgets = [
    "columns",
    "text",
    "photo",
    "about",
    "rooms",
    "gallery",
    "booking",
    "blog",
    "contact",
    "hero",
  ]
  const visible = (b) => b.kind !== "booking" || data.booking_enabled
  switch (panel) {
    case "pages":
      return (
        <>
          {project.pages.map((p) => (
            <button
              key={p.id}
              aria-pressed={p === page}
              onClick={() => {
                jump(p.id)
                show("pages")
              }}
            >
              {p.name}
            </button>
          ))}
          <Field label="Nombre de página" value={page.name} change={(name) => pages({ name })} />
          <button onClick={newPage}>+ Nueva página</button>
          {page !== project.pages[0] && (
            <button
              onClick={() => {
                if (confirm("¿Eliminar la página y sus bloques?")) {
                  update({ pages: project.pages.filter((p) => p !== page) })
                  jump("inicio")
                }
              }}
            >
              Eliminar página
            </button>
          )}
        </>
      )
    case "add":
      return (
        <>
          {widgets
            .filter((k) => k !== "booking" || data.booking_enabled)
            .map((k) => (
              <button
                key={k}
                disabled={["booking", "contact"].includes(k) && items.some((x) => x.kind === k)}
                onClick={() => insert(k)}
              >
                <Icon name="add" />
                {names[k]}
              </button>
            ))}
        </>
      )
    case "layers":
      return (
        <>
          {items.filter(visible).map((b, i) => (
            <button
              key={b.id}
              draggable
              onDragStart={(e) => e.dataTransfer.setData("application/x-section", b.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                const id = e.dataTransfer.getData("application/x-section"),
                  from = items.findIndex((x) => x.id === id)
                if (from >= 0 && id !== b.id) blocks(moveBlock(items, id, items.indexOf(b) - from))
              }}
              onClick={() => {
                pick(b.id)
                scroll(b.id)
              }}
            >
              ⠿ {i + 1} · {names[b.kind]}
            </button>
          ))}
        </>
      )
    case "design":
      return (
        <>
          {[
            ["primary", "Color principal"],
            ["paper", "Fondo"],
          ].map(([k, label]) => (
            <Field
              key={k}
              label={label}
              type="color"
              value={theme[k]}
              change={(v) => update({ theme: { ...theme, [k]: v } })}
            />
          ))}
          <Field
            label="Tipografía"
            options={fonts}
            value={theme.font}
            change={(font) => update({ theme: { ...theme, font } })}
          />
        </>
      )
    case "media":
      return (
        <>
          <Field
            label="Nombre del alojamiento"
            value={draft.display_name}
            change={(display_name) => brand({ display_name })}
          />
          <Field
            label="Correo de contacto"
            value={draft.contact_email}
            change={(contact_email) => brand({ contact_email })}
          />
          <Field
            label="Teléfono"
            value={draft.contact_phone}
            change={(contact_phone) => brand({ contact_phone })}
          />
          <label>
            Subir imagen
            <input
              type="file"
              disabled={saving}
              accept="image/jpeg,image/webp,image/png"
              onChange={(e) => {
                const f = e.target.files[0]
                if (f) {
                  remember()
                  onUpload(f, "gallery")
                }
                e.target.value = ""
              }}
            />
          </label>
          <p>Elegí una foto para la portada.</p>
          {gallery((url) => {
            const hero = items.find((b) => b.kind === "hero")
            if (hero) blocks(items.map((b) => (b === hero ? { ...b, image: url } : b)))
            else brand({ hero_url: url })
          })}
          {(draft.gallery || []).map((url, i) => (
            <button
              key={i}
              onClick={() => {
                remember()
                onRemoveGallery(i)
              }}
            >
              Quitar de galería · {i + 1}
            </button>
          ))}
        </>
      )
    case "seo":
      return (
        <>
          <Field
            label="Título en buscadores"
            value={draft.seo_title}
            change={(seo_title) => brand({ seo_title })}
          />
          <Field
            label="Descripción"
            type="area"
            value={draft.seo_description}
            change={(seo_description) => brand({ seo_description })}
          />
          <button onClick={() => exit("domain")}>Dominio y analítica</button>
        </>
      )
    case "blog":
      return (
        <>
          <p>Las entradas se publican junto con el sitio.</p>
          <button
            onClick={() =>
              update({
                posts: [{ id: uid(), title: "", body: "" }, ...project.posts],
              })
            }
          >
            + Nueva entrada
          </button>
          {!items.some((b) => b.kind === "blog") && (
            <button onClick={() => insert("blog")}>Agregar blog a esta página</button>
          )}
          {project.posts.map((post, i) => {
            const patch = (v) =>
              update({
                posts: project.posts.map((p) => (p === post ? { ...p, ...v } : p)),
              })
            return (
              <details key={post.id} open={i === 0}>
                <summary>{post.title || "Entrada sin título"}</summary>
                <Field label="Título" value={post.title} change={(title) => patch({ title })} />
                <Field label="Texto" type="area" value={post.body} change={(body) => patch({ body })} />
                <button onClick={() => update({ posts: project.posts.filter((p) => p !== post) })}>
                  Eliminar entrada
                </button>
              </details>
            )
          })}
        </>
      )
    case "column":
      return (
        block && <ColumnInspector {...{ block, cell, choose, modify, device, styleChange, Field, gallery }} />
      )
    case "content":
      return (
        block && (
          <>
            <Field
              label={block.kind === "booking" ? "Botón de reserva" : "Título"}
              value={block.title}
              change={(title) => modify({ title })}
            />
            {block.kind !== "booking" && (
              <Field label="Texto" type="area" value={block.body} change={(body) => modify({ body })} />
            )}
            {["hero", "text", "photo", "about"].includes(block.kind) && gallery((image) => modify({ image }))}
            {block.kind === "booking" && canBook && (
              <>
                <details open>
                  <summary>Reservas en la web</summary>
                  <label>
                    <input
                      type="checkbox"
                      checked={site.floating_booking_enabled !== false}
                      onChange={(e) => changeSettings({ floating_booking_enabled: e.target.checked })}
                    />{" "}
                    Mostrar botón flotante
                  </label>
                  {site.floating_booking_enabled !== false && (
                    <>
                      <Field
                        label="Texto del botón flotante"
                        maxLength={40}
                        value={site.floating_booking_label ?? "Reservar"}
                        change={(floating_booking_label) => changeSettings({ floating_booking_label })}
                      />
                      <Field
                        label="Posición del botón"
                        options={[
                          ["bottom_right", "Abajo a la derecha"],
                          ["bottom_left", "Abajo a la izquierda"],
                        ]}
                        value={site.floating_booking_position || "bottom_right"}
                        change={(floating_booking_position) => changeSettings({ floating_booking_position })}
                      />
                    </>
                  )}
                  <label>
                    <input
                      type="checkbox"
                      checked={block.promotions !== false}
                      onChange={(e) => modify({ promotions: e.target.checked })}
                    />{" "}
                    Mostrar promociones públicas
                  </label>
                </details>
                <button onClick={() => exit("engine")}>Configurar motor</button>
              </>
            )}
            {block.kind === "blog" && <button onClick={() => show("blog")}>Editar entradas</button>}
            <button onClick={() => show("media")}>Biblioteca de contenido</button>
          </>
        )
      )
    case "style":
      return (
        block && (
          <>
            {supportsColumns(block.kind) && (
              <button
                onClick={() => {
                  choose("main")
                  show("column")
                }}
              >
                Editar columnas
              </button>
            )}
            <details open>
              <summary>Distribución</summary>
              <div className={s.align}>
                {["left", "center", "right"].map((x, i) => (
                  <button
                    key={x}
                    aria-pressed={(style.align || "center") === x}
                    onClick={() => styleChange("align", x)}
                  >
                    {["Izquierda", "Centro", "Derecha"][i]}
                  </button>
                ))}
              </div>
              {change("Posición", "vertical", "select", "center", {
                options: [
                  ["flex-start", "Arriba"],
                  ["center", "Centro"],
                  ["flex-end", "Abajo"],
                ],
              })}
              {["rooms", "gallery", "blog"].includes(block.kind) &&
                change("Columnas", "columns", "range", 3, { min: 1, max: 4 })}
            </details>
            <details>
              <summary>Estilo y colores</summary>
              {change("Color del texto", "color", "color", block.kind === "hero" ? "#ffffff" : theme.primary)}
              {block.kind === "hero"
                ? change("Oscurecer imagen", "shade", "range", 32, {
                    min: 0,
                    max: 90,
                  })
                : change("Fondo", "background", "color", theme.paper)}
            </details>
            <details>
              <summary>Espaciado</summary>
              {change("Margen interior", "space", "range", 64, {
                min: 0,
                max: 180,
              })}
            </details>
            <details>
              <summary>Tamaño</summary>
              {change("Altura mínima", "height", "range", block.kind === "hero" ? 580 : 140, {
                min: 60,
                max: 1000,
              })}
            </details>
            <details>
              <summary>Animaciones y efectos</summary>
              {change("Entrada", "effect", "select", "none", {
                options: [
                  ["none", "Ninguna"],
                  ["fade", "Aparecer"],
                ],
              })}
            </details>
            <details>
              <summary>Tipografía</summary>
              {change("Fuente", "font", "select", theme.font, {
                options: fonts,
              })}
              {change("Tamaño de título", "size", "range", 48, {
                min: 14,
                max: 112,
              })}
            </details>
            <button
              onClick={() =>
                modify({
                  style: device === "desktop" ? {} : { ...block.style, [device]: {} },
                })
              }
            >
              Restablecer diseño
            </button>
          </>
        )
      )
    default:
      return (
        <p>
          Seleccioná un bloque para editarlo. Los cambios de escritorio se aplican a todos los dispositivos. En
          tablet y celular podés personalizar el diseño. Guardá el borrador antes de salir del PMS.
        </p>
      )
  }
}
