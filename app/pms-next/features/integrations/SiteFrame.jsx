"use client"
import { useState } from "react"
import { createPortal } from "react-dom"
import ProjectCanvas from "./ProjectCanvas"
export function SiteFrame({ mini = false, width = "100%", ...props }) {
  const [doc, setDoc] = useState(null)
  function load(e) {
    const d = e.currentTarget.contentDocument
    for (const node of document.querySelectorAll(
      'link[rel="stylesheet"],style',
    ))
      d.head.append(node.cloneNode(true))
    d.body.style.margin = "0"
    setDoc(d)
  }
  return (
    <>
      <iframe
        title={mini ? "Miniatura del sitio" : "Página del hotel"}
        id={mini ? "thumbnail" : "site-preview"}
        onLoad={load}
        style={{ width }}
        srcDoc="<!doctype html><html lang='es'><head><meta charset='utf-8'></head><body></body></html>"
      />
      {doc && createPortal(<ProjectCanvas {...props} preview />, doc.body)}
    </>
  )
}
const paths = {
  menu: "M3 5h18M3 12h18M3 19h18",
  add: "M12 4v16M4 12h16",
  pages: "M8 3h12v15H8zM4 7v14h12",
  layers: "m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  design: "M3 17V3h6v14a3 3 0 1 1-6 0ZM9 10l6-6 4 4-10 11M14 15h7v6H6",
  media: "M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M15 8h1",
  blog: "M19 14v7H4V3h10M9 12 18 3l3 3-9 9-4 1z",
  seo: "M17 17l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
  desktop: "M2 4h20v13H2zM12 17v4M8 21h8",
  tablet: "M5 2h14v20H5zM11 19h2",
  mobile: "M7 2h10v20H7zM11 19h2",
  undo: "M8 5l-5 5 5 5M3 10h11a6 6 0 0 1 0 12",
  redo: "m16 5 5 5-5 5M21 10H10a6 6 0 0 0 0 12",
  home: "M2 11 12 2l10 9M5 9v12h14V9",
  share: "M12 16V2m-5 5 5-5 5 5M5 11H3v10h18V11h-2",
  close: "M5 5l14 14M19 5 5 19",
  save: "m3 12 6 6L21 5",
  remove: "M3 6h18M9 3h6M6 6l1 15h10l1-15M10 10v7m4-7v7",
  ai: "M12 2q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10Z",
  chart: "M4 20V9m8 11V4m8 16v-7",
  site: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  play: "m6 3 14 9-14 9z",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3l-1 2m0 3h.1",
}
export function Icon({ name }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}
