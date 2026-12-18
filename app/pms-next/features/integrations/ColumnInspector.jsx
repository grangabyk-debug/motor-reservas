import { columnsOf, moveBlock, addColumn, columnsAcross } from "./siteProject.mjs"
export default function ColumnInspector({
  block,
  cell,
  choose,
  modify,
  device,
  styleChange,
  Field,
  gallery,
}) {
  const list = columnsOf(block),
    current = list.find((c) => c.id === cell) || list.find((c) => c.id === "main")
  const key = current.id,
    main = key === "main",
    item = main ? block : current
  const patch = (values) =>
    modify(main ? values : { cells: list.map((c) => (c === current ? { ...c, ...values } : c)) })
  const style = { ...current.style, ...current.style?.[device] }
  function design(k, v) {
    const base = current.style || {}
    const next =
      device === "desktop" ? { ...base, [k]: v } : { ...base, [device]: { ...base[device], [k]: v } }
    modify({ cells: list.map((c) => (c === current ? { ...c, style: next } : c)) })
  }
  function add(side) {
    const cells = addColumn(block, side).cells
    modify({ cells })
    choose(side === "left" ? cells[0].id : cells.at(-1).id)
  }
  return (
    <>
      <details open>
        <summary>Distribución de la sección</summary>
        <Field
          label="Columnas por fila"
          type="range"
          min={1}
          max={list.length}
          value={columnsAcross(block, device)}
          change={(n) => styleChange("across", n)}
        />
        <Field
          label="Separación"
          type="range"
          min={0}
          max={80}
          value={block.style?.[device]?.gap ?? block.style?.gap ?? 24}
          change={(n) => styleChange("gap", n)}
        />
        {list.length < 4 && (
          <>
            <button onClick={() => add("left")}>+ A la izquierda</button>
            <button onClick={() => add("right")}>+ A la derecha</button>
          </>
        )}
      </details>
      <Field
        label="Columna"
        value={key}
        change={choose}
        options={list.map((c, i) => [
          c.id,
          i + 1 + " · " + ((c.id === "main" ? block : c).title || "Sin título"),
        ])}
      />
      <Field label="Título" value={item.title} change={(title) => patch({ title })} />
      <Field label="Texto" type="area" value={item.body} change={(body) => patch({ body })} />
      <details open>
        <summary>Diseño de columna</summary>
        <Field
          label="Alineación"
          options={[
            ["", "Heredar"],
            ["left", "Izquierda"],
            ["center", "Centro"],
            ["right", "Derecha"],
          ]}
          value={style.align}
          change={(v) => design("align", v)}
        />
        <Field
          label="Posición"
          options={[
            ["flex-start", "Arriba"],
            ["center", "Centro"],
            ["flex-end", "Abajo"],
          ]}
          value={style.vertical || "center"}
          change={(v) => design("vertical", v)}
        />
        <Field
          label="Margen interior"
          type="range"
          min={0}
          max={90}
          value={style.space ?? 0}
          change={(v) => design("space", v)}
        />
        <Field
          label="Color de texto"
          type="color"
          value={style.color || block.style?.color || (block.kind === "hero" ? "#ffffff" : "#163e42")}
          change={(v) => design("color", v)}
        />
      </details>
      {!(main && block.kind === "hero") && (
        <details>
          <summary>Imagen</summary>
          {gallery((image) => patch({ image }))}
          {item.image && <button onClick={() => patch({ image: "" })}>Quitar imagen</button>}
        </details>
      )}
      {[-1, 1].map((n, i) => (
        <button
          key={n}
          disabled={!list[list.indexOf(current) + n]}
          onClick={() => modify({ cells: moveBlock(list, key, n) })}
        >
          {i ? "Mover a la derecha" : "Mover a la izquierda"}
        </button>
      ))}
      {!main && (
        <button
          onClick={() => {
            modify({ cells: list.filter((c) => c !== current) })
            choose("main")
          }}
        >
          Eliminar columna
        </button>
      )}
    </>
  )
}
