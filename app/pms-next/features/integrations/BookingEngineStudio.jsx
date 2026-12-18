"use client"
import { useState } from "react"
import { AnalyticsCard } from "./BookingEngineStageTwo"
import {
  DomainSeo,
  EngineEditor,
  IntegrateEditor,
} from "./BookingEngineStudioEditors"
import { projectFrom } from "./siteProject.mjs"
import { publishLabel } from "./websiteStudioModel"
import { Icon, SiteFrame } from "./SiteFrame"
import WebsiteStudio from "./WebsiteStudio"
import s from "./project.module.css"

const date = (value) =>
  value
    ? new Date(value).toLocaleDateString("es-AR", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : ""
export default function BookingEngineStudio(props) {
  const {
    engine,
    draft,
    websiteDraft: site,
    setWebsiteDraft,
    setDraft,
    canBook,
    rooms,
    description,
    publication,
    saving,
    onSaveDraft,
    onSave,
    onCreate,
    revisions,
    onRestoreRevision,
    siteUrl,
    funnel,
  } = props
  const [tab, open] = useState("summary"),
    [editor, edit] = useState(() =>
      typeof window !== "undefined" &&
      new URLSearchParams(location.search).get("website_tab") === "studio"
        ? "canvas"
        : "",
    ),
    [integration, setIntegration] = useState("search")
  const patch = (v) => setDraft((d) => ({ ...d, ...v })),
    patchWebsite = (v) => setWebsiteDraft((w) => ({ ...w, ...v }))
  if (!engine)
    return (
      <section className={s.overview}>
        <h2>Tu sitio web</h2>
        <p>
          Empezá con la información y las habitaciones de tu alojamiento. Podés
          revisar el diseño antes de publicarlo.
        </p>
        <button
          className={s.gold}
          disabled={saving}
          onClick={() => onCreate("managed")}
        >
          Crear sitio web
        </button>
      </section>
    )
  const project = projectFrom(draft, site, description)
  const types = new Map()
  for (const room of rooms) {
    const name = room.tipo || "Habitación"
    if (!types.has(name))
      types.set(name, { name, capacity: room.capacidad || 2 })
  }
  const data = {
    ...draft,
    name: draft.display_name,
    website_studio_config: site.studio_config,
    website_room_types: [...types.values()],
    floating_booking_enabled:site.floating_booking_enabled,
    floating_booking_label:site.floating_booking_label,
    floating_booking_position:site.floating_booking_position,
    booking_enabled: canBook && !!draft.enabled,
  }
  const domain =
      site.custom_domain ||
      new URL(siteUrl, "https://www.habitacionllena.com").host,
    managed = site.mode !== "external",
    live = publication.live,
    status = live
      ? "Publicado"
      : publication.version
        ? "En pausa"
        : "Sin publicar"
  const menu = [
    ["summary", "site", "Resumen del sitio"],
    ["metrics", "chart", "Rendimiento"],
    ["blog", "blog", "Blog"],
    ["media", "media", "Biblioteca de contenido"],
    ["domain", "seo", "Dominio y SEO"],
    ...(canBook
      ? [
          ["engine", "layers", "Reservas"],
          ["integrate", "share", "Integración externa"],
        ]
      : []),
    ["versions", "undo", "Historial de versiones"],
  ]
  const section = menu.find((m) => m[0] === tab) || menu[0]
  function navigate(id) {
    if (["blog", "media"].includes(id)) {
      edit(id)
      return
    }
    open(id)
  }
  const enter = (mode) => {
    if (!site.studio_config?.builder)
      patchWebsite({
        studio_config: { ...site.studio_config, builder: project },
      })
    edit(mode)
  }
  return (
    <div className={s.overview}>
      <nav aria-label="Administración del sitio">
        <strong>{domain}</strong>
        {menu.map(([id, icon, label]) => (
          <button
            key={id}
            aria-pressed={section[0] === id}
            onClick={() => navigate(id)}
          >
            <Icon name={icon} />
            {label}
          </button>
        ))}
      </nav>
      <div className={s.body}>
        <h2>{section[2]}</h2>
        {section[0] === "summary" && (
          <div className={s.summary}>
            <div className={s.thumb} inert={true}>
              <SiteFrame mini width="1200px" project={project} data={data} />
            </div>
            <div className={s.identity}>
              <h3>{site.custom_domain || data.name}</h3>
              {live ? (
                <a href={siteUrl} target="_blank" rel="noreferrer">
                  {siteUrl} ↗
                </a>
              ) : (
                <span>{siteUrl}</span>
              )}
              <div className={s.state}>
                <b data-live={live}>{status}</b>
                {site.published_at && date(site.published_at)}
                {site.draft_saved_at && <span>Borrador guardado</span>}
              </div>
              <div className={s.actions}>
                <button className={s.gold} onClick={() => enter("canvas")}>
                  Editar sitio
                </button>
                <button onClick={() => edit("preview")}>
                  <Icon name="play" />
                  Vista previa
                </button>
                {site.created_at && (
                  <small>Creado el {date(site.created_at)}</small>
                )}
              </div>
            </div>
          </div>
        )}
        {tab === "metrics" && <AnalyticsCard funnel={funnel} />}
        {tab === "versions" && (
          <div className={s.box}>
            {!revisions.length
              ? "Todavía no hay versiones publicadas."
              : revisions.map((v) => (
                  <div className={s.actions} key={v.id}>
                    <b>Versión {v.version}</b>
                    {date(v.created_at)}
                    <button
                      disabled={saving}
                      onClick={() => onRestoreRevision(v)}
                    >
                      Recuperar como borrador
                    </button>
                  </div>
                ))}
          </div>
        )}
        {tab === "domain" && (
          <DomainSeo
            {...props}
            mode={site.mode}
            patch={patch}
            patchWebsite={patchWebsite}
            domainTone={site.domain_status === "verified" ? "green" : "orange"}
          />
        )}
        {tab === "engine" && canBook && (
          <EngineEditor {...props} patch={patch} />
        )}
        {tab === "integrate" && canBook && (
          <>
            <div className={s.actions}>
              <button
                aria-pressed={managed}
                onClick={() => patchWebsite({ mode: "managed", enabled: true })}
              >
                Sitio de Habitación Llena
              </button>
              <button
                aria-pressed={!managed}
                onClick={() =>
                  patchWebsite({ mode: "external", enabled: false })
                }
              >
                Usar mi web externa
              </button>
            </div>
            {!managed && (
              <p>
                Al guardar la conexión, el sitio administrado dejará de estar
                publicado.
              </p>
            )}
            <IntegrateEditor
              {...props}
              patch={patch}
              patchWebsite={patchWebsite}
              integration={integration}
              setIntegration={setIntegration}
            />
          </>
        )}
        {["integrate", "engine", "domain"].includes(tab) && (
          <div className={s.actions}>
            <button disabled={saving} onClick={onSaveDraft}>
              Guardar borrador
            </button>
            <button disabled={saving} className={s.gold} onClick={onSave}>
              {publishLabel(site, live)}
            </button>
          </div>
        )}
      </div>
      {editor && (
        <WebsiteStudio
          {...props}
          data={data}
          project={project}
          start={editor}
          exit={(id = "summary") => {
            edit("")
            open(id)
          }}
        />
      )}
    </div>
  )
}
