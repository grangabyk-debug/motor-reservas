import ui from"./hospitality-shell.module.css"
import StaticCaretGuard from"../StaticCaretGuard"

const HOTEL_IMAGE="https://images.unsplash.com/photo-1564501049412-61c2a3083791?auto=format&fit=crop&w=1800&q=88"

export default function HospitalityShell({eyebrow="HABITACIÓN LLENA",title,copy,children,hotelName="Habitación Llena",productLabel="Gestión hotelera",sceneEyebrow="GESTIÓN HOTELERA",compact=false,backHref=null,backOnScene=false,hideBrand=false,topAligned=false}){
  return <><StaticCaretGuard/><main className={`${ui.page} ${compact?ui.compact:""} ${topAligned?ui.topAligned:""}`}>
    <div className={ui.ambient}/>
    <section className={ui.frame}>
      {backHref&&backOnScene&&<a href={backHref} className={`${ui.back} ${ui.backOverlay}`} aria-label="Volver"><span aria-hidden="true">←</span><b>Volver</b></a>}
      <aside className={ui.scene} style={{backgroundImage:`linear-gradient(180deg,rgba(16,30,49,.08),rgba(16,30,49,.82)),url(${HOTEL_IMAGE})`}}>
        <div className={ui.sceneLeather}/><div className={ui.sceneGlow}/>
        <div className={ui.sceneCopy}><small>{sceneEyebrow}</small><h2>La tecnología también puede sentirse <em>hospitalaria.</em></h2><p>Un escritorio sereno, cálido y preciso para que el equipo vuelva a mirar al huésped.</p></div>
      </aside>
      <section className={ui.surface}>
        <div className={ui.marble}/>
        <div className={`${ui.content} ${hideBrand?ui.brandless:""}`}>
          {backHref&&!backOnScene&&<a href={backHref} className={ui.back} aria-label="Volver"><span aria-hidden="true">←</span><b>Volver</b></a>}
          {!hideBrand&&<a href="/" className={ui.brand}><img src="/logo-habitacion-llena.png" width="40" height="40" alt="" style={{borderRadius:9}}/><div><b>{hotelName}</b><small>{productLabel}</small></div></a>}
          <div className={ui.heading}><small>{eyebrow}</small><h1>{title}</h1>{copy&&<p>{copy}</p>}</div>
          {children}
        </div>
        <div className={ui.wood}/><div className={ui.led}/>
      </section>
    </section>
  </main></>
}
