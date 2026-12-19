import{NextResponse}from"next/server"

const ALLOWED_PATHS=new Set([
 "/soluciones","/producto/recepcion","/producto/reservas","/producto/tarifas","/producto/limpieza","/producto/caja","/producto/informes","/alojamientos/cabanas","/alojamientos/hosterias","/alojamientos/hostels","/alojamientos/hoteles","/marketing/turno.webp","/marketing/copia.webp","/robots.txt","/sitemap.xml" ,
 "/","/integraciones","/precios","/impulso-hotelero","/registro","/pms-admin/solicitudes","/pms-admin/correos","/pms-admin/facturacion","/login","/reset-password","/pms-next","/pms-admin","/pms-admin/nuevo","/manifest.webmanifest","/sw.js","/pms-shift-worker.js","/favicon.ico","/icon.png","/logo-habitacion-llena.png","/marketing/founder-gabriel-color.webp","/marketing/founder-vanina-color.webp","/marketing/founder-gabriel.webp","/marketing/founder-vanina.webp","/marketing/cabins-illustration.webp","/marketing/dashboard.webp","/marketing/planning.webp","/marketing/dashboard-demo-v3.webp","/marketing/finance-demo-v3.webp","/marketing/housekeeping-demo-v3.webp","/marketing/planning-demo-v3.webp","/marketing/planning-tour-v3.mp4","/marketing/planning-tour-v3.webm","/marketing/rates-demo-v3.webp","/marketing/reception-demo-v3.webp","/marketing/reports-demo-v3.webp","/marketing/reservations-demo-v3.webp","/marketing/planning-dense.webp","/marketing/planning-tour-v2.mp4","/marketing/planning-tour-v2.webm","/marketing/reservations.webp","/marketing/reception.webp","/marketing/finance.webp","/marketing/housekeeping.webp","/marketing/rates.webp","/marketing/reports.webp","/marketing/product-tour.webm","/marketing/product-tour.mp4","/terminos","/privacidad","/seguridad","/cookies","/accesibilidad","/mapa-del-sitio"])

function isHabitacionLlenaHost(hostname){
  const host=String(hostname||"").split(":")[0].toLowerCase()
  return host==="habitacionllena.com"||host==="www.habitacionllena.com"||(host.endsWith(".vercel.app")&&(host.startsWith("motor-reservas-")||host.startsWith("motor-reservas-app")))
}

// Only the guest-facing engine and token-protected reservation portal are public.
// The API still validates the hotel's enabled state and the reservation token.
function isPublicBookingPath(pathname){
  return /^\/book\/[a-zA-Z0-9_-]+(?:\/manage\/[a-zA-Z0-9_-]+)?\/?$/.test(pathname)
}

export function proxy(request){
  const host=request.headers.get("x-forwarded-host")||request.headers.get("host")||request.nextUrl.hostname
  const domain=host.split(":")[0].toLowerCase()
  const path=request.nextUrl.pathname
  if(/^\/\d+(?:\/|$)/.test(path)){
    const target=request.nextUrl.clone()
    target.pathname="/pms-next"
    return NextResponse.rewrite(target)
  }
  if(path==="/"&&["staging","app","admin","ayuda"].some(sub=>domain===sub+".habitacionllena.com")){
    const target=request.nextUrl.clone()
    target.pathname=domain.startsWith("admin.")?"/pms-admin":"/pms-next"
    if(domain.startsWith("ayuda."))target.searchParams.set("view","help")
    return NextResponse.redirect(target)
  }
  if(domain==="reservas.habitacionllena.com"&&!ALLOWED_PATHS.has(path)&&isPublicBookingPath("/book"+path)){
    const target=request.nextUrl.clone()
    target.pathname="/book"+path
    return NextResponse.rewrite(target)
  }
  if(!isHabitacionLlenaHost(host)&&domain!=="staging.habitacionllena.com")return NextResponse.next()

  const pathname=request.nextUrl.pathname
  if(pathname.startsWith("/api/")||pathname.startsWith("/_next/")||pathname.startsWith("/icons/")||pathname.startsWith("/images/")||pathname.startsWith("/fonts/")||ALLOWED_PATHS.has(pathname)||isPublicBookingPath(pathname)||/^\/hotel\/[a-zA-Z0-9_-]+\/?$/.test(pathname))return NextResponse.next()

  const url=request.nextUrl.clone()
  url.pathname="/"
  url.search=""
  return NextResponse.redirect(url)
}

export const config={matcher:["/((?!_next/static|_next/image).*)"]}
