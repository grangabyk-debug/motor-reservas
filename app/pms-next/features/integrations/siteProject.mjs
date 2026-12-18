export const names = {
  columns: "Columnas",
  hero: "Portada",
  booking: "Buscador de reservas",
  about: "Presentación",
  rooms: "Habitaciones",
  gallery: "Galería",
  text: "Texto",
  photo: "Imagen",
  contact: "Contacto",
  blog: "Blog",
  faq: "Preguntas frecuentes",
  services: "Servicios",
  location: "Ubicación",
  testimonials: "Opiniones",
  promo: "Promoción",
  benefits: "Ventajas",
}
export const fonts = {
  serif: "Georgia,serif",
  sans: "Arial,sans-serif",
  modern: "Inter,system-ui,sans-serif",
}
export const picture = (x) => (typeof x === "string" ? x : x?.url || x?.src || "")
export const uid = () => crypto.randomUUID()
export function projectFrom(draft, site, description) {
  const cfg = site.studio_config || {}
  if (cfg.builder?.pages?.[0]) return cfg.builder
  const initial = ["hero", "booking", "about", "rooms", "gallery", "contact"]
  for (const id of ["services", "testimonials", "faq"]) if (cfg[id]?.length) initial.splice(-1, 0, id)
  if (cfg.location?.address) initial.splice(-1, 0, "location")
  const enabled = (id) => !site.sections?.some((s) => s.id === id && s.enabled === false)
  const blocks = initial.filter(enabled).map((kind) => ({
    kind,
    id: kind,
    title:
      kind === "booking"
        ? "Reservar"
        : kind === "hero"
          ? cfg.hero?.title || draft.display_name
          : kind === "about"
            ? "Nuestro hotel"
            : names[kind],
    body:
      kind === "hero"
        ? cfg.hero?.subtitle || ""
        : kind === "about"
          ? description
          : kind === "location"
            ? cfg.location.address
            : "",
    style: {},
  }))
  return {
    pages: [{ id: "inicio", name: "Inicio", blocks }],
    theme: { primary: "#163e42", paper: "#fcfbf7", font: "serif" },
    posts: [],
  }
}
export function blockStyle(block, device) {
  const general = block.style || {},
    style = { ...general, ...general[device] }
  return {
    textAlign: style.align,
    paddingBlock: style.space != null ? style.space + "px" : undefined,
    minHeight: style.height ? style.height + "px" : undefined,
    backgroundColor: style.background,
    color: style.color,
    fontFamily: fonts[style.font],
    "--heading": style.size ? style.size + "px" : undefined,
    "--layout": style.columns ? String(style.columns) : undefined,
    "--overlay": style.shade != null ? String(style.shade / 100) : undefined,
    justifyContent: style.vertical,
  }
}
export function moveBlock(items, id, by) {
  const from = items.findIndex((b) => b.id === id),
    to = from + by
  if (from < 0 || to < 0 || to >= items.length) return items
  const next = items.slice()
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}
export const supportsColumns = (kind) => ["hero", "about", "text", "photo", "columns"].includes(kind)
export const columnsOf = (block) => (block.cells?.length ? block.cells : [{ id: "main" }])
export function addColumn(block, side) {
  const cells = columnsOf(block)
  if (!supportsColumns(block.kind) || cells.length >= 4) return block
  const column = { id: uid(), title: "Nueva columna", body: "" }
  return { ...block, cells: side === "left" ? [column, ...cells] : [...cells, column] }
}
export function columnsAcross(block, device) {
  const style = { ...block.style, ...block.style?.[device] }
  const count = columnsOf(block).length
  const across =
    block.style?.[device]?.across ??
    (device === "mobile" ? 1 : device === "tablet" ? Math.min(count, 2) : style.across)
  return Math.min(count, Math.max(1, Number(across) || count))
}
export function columnLayout(block, device) {
  const style = { ...block.style, ...block.style?.[device] }
  return {
    gridTemplateColumns: "repeat(" + columnsAcross(block, device) + ",minmax(0,1fr))",
    gap: (style.gap ?? 24) + "px",
  }
}
